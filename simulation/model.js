'use strict';

(() => {
  const {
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
    cycleStepCount,
  } = AircraftEngineModel;

  const portLayout = {
    [ports.temperature]: [
      ['Резерв', 'reserved', 15, 11],
      ['ТД', 'temp-input', 10, 0],
    ],
    [ports.adcInput]: [
      ['Резерв', 'reserved', 15, 11],
      ['Готовность АЦП', 'adc-ready', 10],
      ['Код АЦП', 'adc-code', 9, 0],
    ],
    [ports.adcOutput]: [
      ['Резерв', 'reserved', 15, 8],
      ['ЛТ', 'temp-lamps', 7, 3],
      ['Запуск АЦП', 'adc-start', 2],
      ['Канал', 'mux-channel', 1, 0],
    ],
    [ports.alarm]: [
      ['ЛВ', 'vibration-lamps', 15, 12],
      ['Звук', 'sound-control', 11],
      ['Запуск ЦАП', 'dac-start', 10],
      ['Код ЦАП', 'dac-code', 9, 0],
    ],
  };

  const vibrationPresets = [300, 600, 550, 900];
  const incidentStages = [
    {heatLamps: [], vibration: [199, 200, 399, 0]},
    {heatLamps: [1, 2], vibration: [450, 451, 810, 811]},
    {heatLamps: [1], vibration: [199, 0, 810, 0]},
    {heatLamps: [], vibration: [140, 120, 230, 200]},
  ];
  const byId = (id) => document.getElementById(id);
  const hex = (value, width) => value.toString(16).toUpperCase().padStart(width, '0') + 'h';

  function cloneTemplate(id) {
    return document.importNode(byId(id).content, true).firstElementChild;
  }

  function mountTemperatureSensors(container) {
    return Array.from({length: temperatureSensorCount}, (_, index) => {
      const row = cloneTemplate('temperature-template');
      const input = row.querySelector('input');
      const name = `ТД${index + 1}`;
      row.querySelector('[data-name]').textContent = name;
      input.setAttribute('aria-label', `${name}, превышение температуры`);
      container.append(row);
      return input;
    });
  }

  function mountVibrationSensors(container) {
    return Array.from({length: channelCount}, (_, index) => {
      const card = cloneTemplate('vibration-template');
      const input = card.querySelector('input[type=number]');
      const slider = card.querySelector('input[type=range]');
      const meter = card.querySelector('meter');
      const name = `ДВ${index + 1}`;

      card.id = `sensor-${index}`;
      card.querySelector('[data-name]').textContent = name;
      input.id = `vibration-value-${index + 1}`;
      card.querySelector('label').htmlFor = input.id;
      for (const control of [input, slider, meter]) control.max = vibrationMax;
      input.setAttribute('aria-label', `${name}, ввод, мкм/с`);
      slider.setAttribute('aria-label', `${name}, ползунок`);
      meter.setAttribute('aria-label', `${name}, измеренная вибрация в мкм/с`);

      slider.addEventListener('input', () => { input.value = slider.value; });
      input.addEventListener('input', () => {
        if (input.validity.valid && input.value !== '') slider.value = input.value;
      });

      const speedText = card.querySelector('[data-sample="speed"]');
      const sensorText = card.querySelector('[data-sample="sensor_mv"]');
      const adcText = card.querySelector('[data-sample="adc_mv"]');
      const codeText = card.querySelector('[data-sample="code"]');

      container.append(card);
      return {
        card,
        input,
        slider,
        renderSample({speed, sensorMv, adcMv, code}) {
          meter.value = speed;
          speedText.textContent = speed;
          sensorText.textContent = sensorMv.toFixed(3);
          adcText.textContent = adcMv.toFixed(3);
          codeText.textContent = `${hex(code, 3)} / ${code}`;
        },
      };
    });
  }

  function mountPorts(container) {
    return Object.fromEntries(Object.entries(portLayout).map(([address, fields]) => {
      const port = cloneTemplate('port-template');
      port.id = `port-${address}`;
      port.querySelector('strong').textContent = `${address}h`;
      const word = port.querySelector('.word');
      const keys = port.querySelector('.port-keys');
      const bits = port.querySelector('.bits');
      const bitViews = [];

      for (const [name, style, high, low = high] of fields) {
        for (let bit = high; bit >= low; bit--) {
          const bitView = cloneTemplate('port-bit-template');
          bitView.classList.add(style);
          bitView.title = `Бит ${bit} (${name})`;
          bitView.querySelector('span').textContent = bit;
          bitViews.push({bit, value: bitView.querySelector('b')});
          bits.append(bitView);
        }
        if (style !== 'reserved') {
          const key = document.createElement('span');
          const range = high === low ? high : `${high}:${low}`;
          key.classList.add('port-key', style);
          key.textContent = `${name} [${range}]`;
          keys.append(key);
        }
      }

      container.append(port);
      return [address, (portWord) => {
        word.textContent = hex(portWord, 4);
        for (const {bit, value} of bitViews) {
          const on = (portWord >> bit) & 1;
          value.textContent = on;
          value.classList.toggle('on', on === 1);
        }
      }];
    }));
  }

  function mountLampGroup(container, prefix, count) {
    const lamps = Array.from({length: count}, (_, index) => {
      const lamp = cloneTemplate('lamp-template');
      lamp.querySelector('[data-name]').textContent = `${prefix}${index + 1}`;
      container.append(lamp);
      return {lamp, state: lamp.querySelector('.lamp-state')};
    });

    return (bits) => {
      lamps.forEach(({lamp, state}, index) => {
        const on = Boolean(bits & (1 << index));
        lamp.classList.toggle('on', on);
        state.textContent = on ? 'Горит' : 'Погашена';
      });
    };
  }

  function mountScenarioControls(container, prefix, count, apply) {
    function addCheckbox(name) {
      const label = cloneTemplate('scenario-template');
      label.querySelector('span').textContent = name;
      container.append(label);
      return label.querySelector('input');
    }

    const lamps = Array.from({length: count}, (_, index) => addCheckbox(`${prefix}${index + 1}`));
    const all = addCheckbox(`Все ${prefix}`);
    let requested = lamps.map(() => false);

    lamps.forEach((lamp, index) => {
      lamp.addEventListener('change', () => {
        const selection = [...requested];
        selection[index] = lamp.checked;
        apply(selection);
      });
    });
    all.addEventListener('change', () => apply(lamps.map(() => all.checked)));

    return (active, selection = active) => {
      requested = selection;
      lamps.forEach((lamp, index) => { lamp.checked = active[index]; });
      all.checked = active.every(Boolean);
      all.indeterminate = !all.checked && active.some(Boolean);
    };
  }

  function setupScenarios(temperatureInputs, vibrationSensors, readTemperature) {
    const incidentButton = byId('incident-scenario');
    const incidentName = incidentButton.textContent;
    let nextIncidentStage;

    const updateTemperatureControls = mountScenarioControls(byId('heat-tests'), 'ЛТ',
      temperatureGroups.length, (selection) => {
        stopIncident();
        applyTemperaturePreset(selection);
      });

    const updateVibrationControls = mountScenarioControls(byId('vibration-tests'), 'ЛВ',
      vibrationPresets.length, (selection) => {
        stopIncident();
        for (let start = 0; start < channelCount; start += channelsPerGroup) {
          const preset = vibrationPresets.slice(start, start + channelsPerGroup)
            .filter((_, offset) => selection[start + offset]);
          vibrationSensors.slice(start, start + channelsPerGroup).forEach(({input, slider}, offset) => {
            input.value = slider.value = preset[offset] ?? 0;
          });
        }
        syncVibrationScenarios();
      });

    function stopIncident() {
      nextIncidentStage = undefined;
      incidentButton.textContent = incidentName;
    }

    function applyTemperaturePreset(selection) {
      const hot = new Set(temperatureGroups.filter((_, index) => selection[index]).flat());
      temperatureInputs.forEach((input, index) => { input.checked = hot.has(index + 1); });
      updateTemperatureControls(temperatureLampStates(readTemperature()), selection);
    }

    function applyInputs(heatLamps, speeds) {
      applyTemperaturePreset(temperatureGroups.map((_, index) => heatLamps.includes(index + 1)));
      vibrationSensors.forEach(({input, slider}, index) => {
        input.value = slider.value = speeds[index] ?? 0;
      });
      syncVibrationScenarios();
    }

    function syncTemperatureScenarios() {
      updateTemperatureControls(temperatureLampStates(readTemperature()));
    }

    function syncVibrationScenarios() {
      const active = vibrationPresets.map(() => false);
      vibrationSensors.forEach(({card, slider}, channel) => {
        const {code} = vibrationSample(slider.valueAsNumber);
        const lamp = lampIndexForSample(channel, code);
        card.dataset.zone = lamp < 0 ? 'normal' : lamp % 2 === 0 ? 'warning' : 'high';
        if (lamp >= 0) active[lamp] = true;
      });
      updateVibrationControls(active);
    }

    byId('temperature').addEventListener('change', () => {
      stopIncident();
      syncTemperatureScenarios();
    });
    byId('vibration').addEventListener('input', () => {
      stopIncident();
      syncVibrationScenarios();
    });
    byId('normal-scenario').addEventListener('click', () => {
      stopIncident();
      applyInputs([], []);
    });
    incidentButton.addEventListener('click', () => {
      if (nextIncidentStage !== undefined) {
        stopIncident();
        return;
      }
      nextIncidentStage = 0;
      incidentButton.textContent = 'Отменить сценарий';
    });
    syncTemperatureScenarios();
    syncVibrationScenarios();

    return function applyNextIncidentStage() {
      if (nextIncidentStage === undefined) return;
      const {heatLamps, vibration} = incidentStages[nextIncidentStage];
      applyInputs(heatLamps, vibration);
      nextIncidentStage = (nextIncidentStage + 1) % incidentStages.length;
    };
  }

  function createFlowView() {
    const chart = byId('flow-chart');
    const channelLabel = byId('flow-channel');
    const position = byId('flow-position');
    const phases = new Map(
      Array.from(chart.querySelectorAll('[data-phase]'), (element) => [element.dataset.phase, element]),
    );
    let currentStep;
    let currentSubstep;

    return ({phase, branch, channel}, stepNumber) => {
      const element = phases.get(phase);
      const step = element.closest('.flow-step');
      const substep = element === step ? null : element;
      if (step !== currentStep) {
        currentStep?.classList.remove('current');
        currentStep?.removeAttribute('aria-current');
        step.classList.add('current');
        step.setAttribute('aria-current', 'step');
        currentStep = step;
      }
      if (substep !== currentSubstep) {
        currentSubstep?.removeAttribute('aria-current');
        substep?.setAttribute('aria-current', 'true');
        currentSubstep = substep;
      }

      position.textContent = `Шаг ${stepNumber} из ${cycleStepCount}`;
      chart.dataset.branch = branch ?? '';
      if (channel !== undefined) {
        channelLabel.textContent = `ДВ${channel + 1}`;
        channelLabel.hidden = false;
      } else if (phase === 'temperature' || phase === 'alarm') {
        channelLabel.hidden = true;
      }
    };
  }

  function createSoundPanel() {
    const panel = byId('sound-panel');
    const toggle = byId('sound-toggle');
    const state = byId('sound-state');
    const dacCode = byId('dac-code');
    const dacVoltage = byId('dac-voltage');
    let audio;
    let enabled = true;
    let alarmOn = false;
    let voltage = dacMin;

    async function enableAudio() {
      if (!window.AudioContext) return;
      try {
        if (!audio) {
          const context = new AudioContext();
          const gain = context.createGain();
          gain.gain.value = 0;
          gain.connect(context.destination);
          audio = {context, gain, tone: null};
        }
        if (audio.context.state !== 'running') await audio.context.resume();
      } catch (error) {
        console.warn('Не удалось запустить звук модели', error);
      }
    }

    function updateTone() {
      if (!audio) return;
      const volume = enabled && alarmOn ? 0.05 * (voltage - dacMin) / (dacMax - dacMin) : 0;
      const now = audio.context.currentTime;
      const level = audio.gain.gain;
      level.cancelScheduledValues(now);
      if (volume === 0) {
        level.value = 0;
        return;
      }
      if (!audio.tone) {
        const tone = audio.context.createOscillator();
        tone.frequency.value = 660;
        tone.connect(audio.gain);
        tone.start();
        audio.tone = tone;
      }
      level.setTargetAtTime(volume, now, 0.012);
    }

    toggle.addEventListener('click', () => {
      enabled = !enabled;
      toggle.setAttribute('aria-pressed', String(enabled));
      toggle.title = enabled ? 'Отключить звук' : 'Включить звук';
      state.textContent = enabled ? 'Звук включён' : 'Звук выключен';
      if (enabled) enableAudio();
      updateTone();
    });

    return {
      enableAudio,
      setAlarm(active) {
        if (active === alarmOn) return;
        alarmOn = active;
        panel.classList.toggle('active', active);
        updateTone();
      },
      renderDac({code, voltage: outputVoltage}) {
        dacCode.textContent = `${hex(code, 3)} / ${code}`;
        dacVoltage.textContent = `${outputVoltage.toFixed(3)} В`;
        if (outputVoltage === voltage) return;
        voltage = outputVoltage;
        updateTone();
      },
    };
  }

  function readVibration({input}) {
    if (!input.validity.valid || input.value === '') {
      input.focus();
      throw new Error(`Введите целое значение вибрации от 0 до ${vibrationMax} мкм/с.`);
    }
    return input.valueAsNumber;
  }

  function setupModel() {
    const run = byId('run');
    const step = byId('step');
    const pace = byId('pace');
    const errorMessage = byId('flow-error');
    const temperatureInputs = mountTemperatureSensors(byId('temperature'));
    const vibrationSensors = mountVibrationSensors(byId('vibration'));
    const renderPorts = mountPorts(byId('ports'));
    const renderHeatLamps = mountLampGroup(byId('heat-lamps'), 'ЛТ', temperatureGroups.length);
    const renderVibrationLamps = mountLampGroup(byId('vibration-lamps'), 'ЛВ', vibrationPresets.length);
    const renderFlow = createFlowView();
    const sound = createSoundPanel();

    const readTemperature = () => temperatureInputs.map((input) => input.checked);
    const applyNextIncidentStage = setupScenarios(temperatureInputs, vibrationSensors, readTemperature);

    let running = false;
    let timer;
    let cycle;
    let frame;
    let stepNumber = 0;

    function selectChannel(channel) {
      vibrationSensors.forEach(({card}, index) => card.classList.toggle('selected', index === channel));
    }

    function renderFrame({ports: words = {}, phase, sample, dac}) {
      for (const [address, word] of Object.entries(words)) renderPorts[address](word);
      if (phase === 'channel') {
        const word = words[ports.adcOutput];
        renderHeatLamps(word >> heatLampShift);
        selectChannel(word & channelMask);
      }
      if (phase === 'output') {
        const word = words[ports.alarm];
        renderVibrationLamps(word >> vibrationLampShift);
        sound.setAlarm(Boolean(word & soundOn));
        selectChannel(null);
      }
      if (sample) vibrationSensors[sample.channel].renderSample(sample);
      if (phase === 'dac-start') sound.renderDac(dac);
    }

    function setRunning(value) {
      running = value;
      clearTimeout(timer);
      run.textContent = value ? 'Пауза' : 'Пуск';
      run.setAttribute('aria-pressed', String(value));
      step.disabled = value;
    }

    function advance() {
      try {
        if (!cycle) {
          applyNextIncidentStage();
          vibrationSensors.forEach(readVibration);
          cycle = simulateCycle(readTemperature());
          stepNumber = 0;
        }
        const speed = frame?.phase === 'channel' ? readVibration(vibrationSensors[frame.channel]) : undefined;
        frame = cycle.next(speed).value;
        renderFlow(frame, ++stepNumber);
        renderFrame(frame);
        if (frame.phase === 'dac-reset') cycle = undefined;
        errorMessage.hidden = true;
        errorMessage.textContent = '';
      } catch (error) {
        setRunning(false);
        errorMessage.hidden = false;
        errorMessage.textContent = error.message;
      } finally {
        if (running) timer = setTimeout(advance, Number(pace.value));
      }
    }

    run.addEventListener('click', () => {
      setRunning(!running);
      if (running) {
        sound.enableAudio();
        advance();
      }
    });
    step.addEventListener('click', () => {
      sound.enableAudio();
      advance();
    });
  }

  setupModel();
})();
