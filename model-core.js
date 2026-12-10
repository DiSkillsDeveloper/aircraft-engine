'use strict';

const AircraftEngineModel = (() => {
  const temperatureSensorCount = 11;
  const temperatureGroups = [
    [1, 2, 10, 11],
    [3, 4, 5, 6],
    [5, 6, 9, 10, 11],
    [4, 5, 6, 7, 8, 11],
    [1, 7, 8, 9, 11],
  ];

  const vibrationMax = 1100;
  const channelsPerGroup = 2;
  const vibrationThresholds = [[200, 450], [400, 810]];
  const channelCount = vibrationThresholds.length * channelsPerGroup;

  const levels = 2 ** 10;
  const codeMask = levels - 1;
  const adcStart = 1 << 2;
  const adcReady = 1 << 10;
  const dacStart = 1 << 10;
  const soundOn = 1 << 11;
  const channelMask = 0b11;
  const heatLampShift = 3;
  const vibrationLampShift = 12;

  const dacMin = 8;
  const dacMax = 24;
  const alarmVoltages = [15.6, 19.2, 19.2, 22.8];

  const ports = {
    temperature: '300',
    adcInput: '301',
    adcOutput: '302',
    alarm: '303',
  };

  function quantize(value, minimum, maximum) {
    const code = Math.round((value - minimum) * levels / (maximum - minimum));
    return Math.max(0, Math.min(codeMask, code));
  }

  function vibrationSample(speed) {
    const sensorMv = 250 * speed / vibrationMax;
    const adcMv = 8 * sensorMv;
    return {speed, sensorMv, adcMv, code: quantize(adcMv, 0, 2000)};
  }

  const adcLimits = vibrationThresholds.map((group) => group.map((speed) => vibrationSample(speed).code));

  function temperatureLampStates(inputs) {
    return temperatureGroups.map((group) => group.every((sensor) => inputs[sensor - 1]));
  }

  function lampIndexForSample(channel, code) {
    const group = Math.floor(channel / channelsPerGroup);
    const [lower, upper] = adcLimits[group];
    if (code < lower) return -1;
    return group * 2 + Number(code > upper);
  }

  function alarmWord(samples) {
    let lamps = 0;
    for (const [channel, {code}] of samples.entries()) {
      const lamp = lampIndexForSample(channel, code);
      if (lamp >= 0) lamps |= 1 << lamp;
    }
    if (lamps === 0) return 0;

    const bothGroups = (lamps & 0b0011) && (lamps & 0b1100);
    const voltage = bothGroups ? dacMax : alarmVoltages[Math.floor(Math.log2(lamps))];
    return (lamps << vibrationLampShift) | soundOn | quantize(voltage, dacMin, dacMax);
  }

  function encodeBits(flags) {
    return flags.reduce((word, on, bit) => word | (Number(on) << bit), 0);
  }

  function* simulateCycle(temperatureInputs) {
    const heatWord = encodeBits(temperatureLampStates(temperatureInputs)) << heatLampShift;
    yield {phase: 'temperature', ports: {[ports.temperature]: encodeBits(temperatureInputs)}};

    const samples = [];
    for (let channel = 0; channel < channelCount; channel++) {
      const selectWord = heatWord | channel;
      // The next step starts the ADC and holds this channel's current input.
      const speed = yield {phase: 'channel', channel, ports: {[ports.adcOutput]: selectWord}};
      const sample = vibrationSample(speed);
      yield {
        phase: 'adc-start',
        ports: {[ports.adcOutput]: selectWord | adcStart, [ports.adcInput]: 0},
      };
      yield {phase: 'adc-reset', ports: {[ports.adcOutput]: selectWord}};
      yield {phase: 'adc-wait'};
      samples.push(sample);
      yield {
        phase: 'adc-read',
        ports: {[ports.adcInput]: adcReady | sample.code},
        sample: {channel, ...sample},
      };
      yield {phase: 'channel-check', branch: channel === channelCount - 1 ? 'done' : 'repeat'};
    }

    const output = alarmWord(samples);
    const code = output & codeMask;
    const dac = {code, voltage: dacMin + code * (dacMax - dacMin) / levels};
    yield {phase: 'alarm'};
    yield {phase: 'output', ports: {[ports.alarm]: output}};
    yield {
      phase: 'dac-start',
      ports: {[ports.alarm]: output | dacStart},
      dac,
    };
    yield {phase: 'dac-reset', ports: {[ports.alarm]: output}, dac};
  }

  return {
    temperatureSensorCount,
    temperatureGroups,
    temperatureLampStates,
    vibrationMax,
    vibrationSample,
    lampIndexForSample,
    channelCount,
    channelsPerGroup,
    channelMask,
    heatLampShift,
    vibrationLampShift,
    ports,
    soundOn,
    dacMin,
    dacMax,
    simulateCycle,
    cycleStepCount: 1 + channelCount * 6 + 4, // Temperature, ADC channels, alarm and DAC.
  };
})();
