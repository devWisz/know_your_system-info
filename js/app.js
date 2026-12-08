/*
 * Main UI Controller
 * Wires up the System Info Analyzer and the Windows/macOS Command Reference.
 */
(function (global) {
  'use strict';

  var data = global.SystemInfoData;
  var analyzer = global.SystemInfoAnalyzer;

  var state = {
    activeCollectorId: data.COLLECTORS[0].id,
    selectedSymptoms: {},
    lastResult: null,
    cmdOsFilter: 'all',
    cmdScenarioFilter: 'all',
    cmdSearchQuery: ''
  };

  function el(id) {
    return document.getElementById(id);
  }

  function copyText(text, buttonEl) {
    var done = function () {
      if (!buttonEl) return;
      var orig = buttonEl.textContent;
      buttonEl.textContent = 'Copied';
      buttonEl.classList.add('is-copied');
      setTimeout(function () {
        buttonEl.textContent = orig;
        buttonEl.classList.remove('is-copied');
      }, 1400);
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () {
        fallbackCopy(text, done);
      });
    } else {
      fallbackCopy(text, done);
    }
  }

  function fallbackCopy(text, onDone) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
    } catch (e) {
      // Ignore clipboard failure in restricted contexts
    }
    document.body.removeChild(ta);
    if (onDone) onDone();
  }

  /* ==================== COLLECTOR BAR ==================== */
  function renderCollectors() {
    var tabsEl = el('collector-tabs');
    tabsEl.innerHTML = '';

    data.COLLECTORS.forEach(function (item) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'seg-btn' + (item.id === state.activeCollectorId ? ' is-active' : '');
      btn.textContent = item.label;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', item.id === state.activeCollectorId ? 'true' : 'false');
      btn.addEventListener('click', function () {
        state.activeCollectorId = item.id;
        renderCollectors();
      });
      tabsEl.appendChild(btn);
    });

    var active = data.COLLECTORS.find(function (c) {
      return c.id === state.activeCollectorId;
    }) || data.COLLECTORS[0];

    el('collector-note').textContent = active.note;
    el('collector-command').textContent = active.command;
  }

  /* ==================== SYMPTOM CHIPS ==================== */
  function renderSymptoms() {
    var container = el('symptom-list');
    container.innerHTML = '';

    data.SYMPTOMS.forEach(function (sym) {
      var label = document.createElement('label');
      label.className = 'symptom-chip';

      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.value = sym.id;
      cb.checked = !!state.selectedSymptoms[sym.id];
      cb.addEventListener('change', function () {
        if (cb.checked) {
          state.selectedSymptoms[sym.id] = true;
        } else {
          delete state.selectedSymptoms[sym.id];
        }
      });

      var span = document.createElement('span');
      span.textContent = sym.label;

      label.appendChild(cb);
      label.appendChild(span);
      container.appendChild(label);
    });
  }

  /* ==================== ANALYZER RENDERING ==================== */
  function runAnalysis() {
    var rawText = el('sysinfo-input').value;
    var activeSymptoms = Object.keys(state.selectedSymptoms);
    var activeCollector = data.COLLECTORS.find(function (c) {
      return c.id === state.activeCollectorId;
    });
    var preferredOs = activeCollector ? activeCollector.os : 'unknown';

    var result = analyzer.diagnose(rawText, activeSymptoms, preferredOs);
    state.lastResult = result;
    renderResults(result);
  }

  function renderResults(result) {
    var panel = el('results-panel');
    panel.hidden = false;

    // Counts line
    var counts = { critical: 0, warning: 0, info: 0 };
    result.findings.forEach(function (f) {
      if (counts[f.severity] !== undefined) counts[f.severity] += 1;
    });

    var countParts = [];
    if (counts.critical) countParts.push(counts.critical + ' critical');
    if (counts.warning) countParts.push(counts.warning + ' warning' + (counts.warning > 1 ? 's' : ''));
    if (counts.info) countParts.push(counts.info + ' info / guide' + (counts.info > 1 ? 's' : ''));
    if (result.passed.length) countParts.push(result.passed.length + ' passed');
    el('results-counts').textContent = countParts.join('  |  ') || 'Analysis complete';

    // Profile Summary grid
    var p = result.profile;
    var cells = [];
    if (p.osName) {
      cells.push({
        k: 'Operating System',
        v: p.osName + (p.osVersion ? ' (' + p.osVersion + ')' : '')
      });
    }
    if (p.hardwareModel) cells.push({ k: 'Model', v: p.hardwareModel });
    if (p.architecture) cells.push({ k: 'Architecture', v: p.architecture });
    if (p.cpu) cells.push({ k: 'Processor', v: p.cpu });
    if (p.totalRamGB !== null) {
      var ramText = p.totalRamGB + ' GB total';
      if (p.availRamGB !== null) ramText += ' / ' + p.availRamGB + ' GB free';
      if (p.swapUsedGB !== null) ramText += ' (swap: ' + p.swapUsedGB + ' GB)';
      cells.push({ k: 'Memory', v: ramText });
    }
    if (p.disks.length > 0) {
      var d = p.disks[0];
      var dText = d.mount + ': ';
      var dParts = [];
      if (d.freeGB !== null) dParts.push(d.freeGB + ' GB free');
      if (d.totalGB !== null) dParts.push(d.totalGB + ' GB total');
      if (d.usedPct !== null) dParts.push(d.usedPct + '% used');
      cells.push({ k: 'Storage', v: dText + dParts.join(', ') });
    }
    if (p.batteryHealthPct !== null || p.batteryCycles !== null || p.batteryCondition) {
      var bParts = [];
      if (p.batteryHealthPct !== null) bParts.push(p.batteryHealthPct + '% health');
      if (p.batteryCycles !== null) bParts.push(p.batteryCycles + ' cycles');
      if (p.batteryCondition) bParts.push(p.batteryCondition);
      cells.push({ k: 'Battery', v: bParts.join(', ') });
    }
    if (p.uptimeDays !== null) {
      cells.push({ k: 'Uptime', v: p.uptimeDays + ' days' });
    }

    var summaryEl = el('profile-summary');
    summaryEl.innerHTML = '';
    if (cells.length > 0) {
      summaryEl.hidden = false;
      cells.forEach(function (item) {
        var cell = document.createElement('div');
        cell.className = 'profile-cell';
        var kEl = document.createElement('span');
        kEl.className = 'profile-key';
        kEl.textContent = item.k;
        var vEl = document.createElement('span');
        vEl.className = 'profile-val';
        vEl.textContent = item.v;
        cell.appendChild(kEl);
        cell.appendChild(vEl);
        summaryEl.appendChild(cell);
      });
    } else {
      summaryEl.hidden = true;
    }

    // Findings list
    var listEl = el('findings-list');
    listEl.innerHTML = '';

    if (result.findings.length === 0 && result.passed.length > 0) {
      var healthyMsg = document.createElement('div');
      healthyMsg.className = 'empty-state';
      healthyMsg.textContent = 'No issues detected from the provided system information.';
      listEl.appendChild(healthyMsg);
    }

    result.findings.forEach(function (f) {
      var article = document.createElement('article');
      article.className = 'finding-item sev-' + f.severity;

      var top = document.createElement('div');
      top.className = 'finding-top';

      var sevBadge = document.createElement('span');
      sevBadge.className = 'badge badge-' + f.severity;
      sevBadge.textContent = f.severity.toUpperCase();

      var catBadge = document.createElement('span');
      catBadge.className = 'badge badge-subtle';
      catBadge.textContent = f.category;

      top.appendChild(sevBadge);
      top.appendChild(catBadge);
      article.appendChild(top);

      var title = document.createElement('h4');
      title.className = 'finding-title';
      title.style.textTransform = 'none';
      title.style.letterSpacing = '0';
      title.style.color = 'var(--text)';
      title.textContent = f.title;
      article.appendChild(title);

      if (f.metric) {
        var metric = document.createElement('p');
        metric.className = 'finding-metric';
        metric.textContent = 'Detected: ' + f.metric;
        article.appendChild(metric);
      }

      var summary = document.createElement('p');
      summary.className = 'finding-summary';
      summary.textContent = f.summary;
      article.appendChild(summary);

      if (f.steps && f.steps.length > 0) {
        var ol = document.createElement('ol');
        ol.className = 'solution-steps';
        f.steps.forEach(function (step) {
          var li = document.createElement('li');
          li.textContent = step;
          ol.appendChild(li);
        });
        article.appendChild(ol);
      }

      if (f.commands && f.commands.length > 0) {
        var cmdsWrap = document.createElement('div');
        cmdsWrap.className = 'finding-commands';

        f.commands.forEach(function (cmdObj) {
          var wrap = document.createElement('div');

          var cmdLabel = document.createElement('div');
          cmdLabel.className = 'finding-cmd-label';
          cmdLabel.textContent = cmdObj.label + ' (' + cmdObj.shell + ')';

          var row = document.createElement('div');
          row.className = 'code-row';

          var pre = document.createElement('pre');
          pre.className = 'code-block';
          var code = document.createElement('code');
          code.textContent = cmdObj.command;
          pre.appendChild(code);

          var copyBtn = document.createElement('button');
          copyBtn.type = 'button';
          copyBtn.className = 'btn btn-copy';
          copyBtn.textContent = 'Copy';
          copyBtn.addEventListener('click', function () {
            copyText(cmdObj.command, copyBtn);
          });

          row.appendChild(pre);
          row.appendChild(copyBtn);
          wrap.appendChild(cmdLabel);
          wrap.appendChild(row);
          cmdsWrap.appendChild(wrap);
        });

        article.appendChild(cmdsWrap);
      }

      listEl.appendChild(article);
    });

    // Passed checks
    var passedBlock = el('passed-block');
    var passedList = el('passed-list');
    passedList.innerHTML = '';

    if (result.passed.length > 0) {
      passedBlock.hidden = false;
      result.passed.forEach(function (text) {
        var li = document.createElement('li');
        li.textContent = text;
        passedList.appendChild(li);
      });
    } else {
      passedBlock.hidden = true;
    }
  }

  /* ==================== COMMAND DIRECTORY ==================== */
  function renderScenarioFilters() {
    var wrap = el('scenario-filters');
    wrap.innerHTML = '';

    data.SCENARIOS.forEach(function (sc) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pill-btn' + (sc.id === state.cmdScenarioFilter ? ' is-active' : '');
      btn.textContent = sc.label;
      btn.addEventListener('click', function () {
        state.cmdScenarioFilter = sc.id;
        renderScenarioFilters();
        renderCommands();
      });
      wrap.appendChild(btn);
    });
  }

  function renderCommands() {
    var q = state.cmdSearchQuery.trim().toLowerCase();
    var filtered = data.COMMANDS.filter(function (cmd) {
      if (state.cmdOsFilter !== 'all' && cmd.os !== state.cmdOsFilter) return false;
      if (state.cmdScenarioFilter !== 'all' && cmd.scenario !== state.cmdScenarioFilter) return false;
      if (!q) return true;

      var haystack = [
        cmd.title,
        cmd.description,
        cmd.command,
        cmd.os,
        cmd.shell,
        cmd.scenario,
        (cmd.tags || []).join(' ')
      ]
        .join(' ')
        .toLowerCase();

      return haystack.indexOf(q) !== -1;
    });

    el('cmd-count').textContent =
      'Showing ' +
      filtered.length +
      ' of ' +
      data.COMMANDS.length +
      ' commands';

    var container = el('commands-container');
    container.innerHTML = '';

    if (filtered.length === 0) {
      var empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = 'No commands match your filter. Try a different keyword or reset the OS/scenario filter.';
      container.appendChild(empty);
      return;
    }

    // Group by scenario order defined in data.SCENARIOS
    var scenarioMap = {};
    data.SCENARIOS.forEach(function (sc) {
      scenarioMap[sc.id] = sc.label;
    });

    var groups = {};
    filtered.forEach(function (cmd) {
      if (!groups[cmd.scenario]) groups[cmd.scenario] = [];
      groups[cmd.scenario].push(cmd);
    });

    data.SCENARIOS.forEach(function (sc) {
      var items = groups[sc.id];
      if (!items || items.length === 0) return;

      var groupDiv = document.createElement('div');

      var heading = document.createElement('h3');
      heading.className = 'scenario-group-title';
      heading.textContent = scenarioMap[sc.id] || sc.id;
      groupDiv.appendChild(heading);

      var ul = document.createElement('ul');
      ul.className = 'command-list';

      items.forEach(function (cmd) {
        var li = document.createElement('li');
        li.className = 'command-row';

        var head = document.createElement('div');
        head.className = 'command-row-head';

        var title = document.createElement('span');
        title.className = 'command-title';
        title.textContent = cmd.title;

        var meta = document.createElement('div');
        meta.className = 'command-meta';

        var osBadge = document.createElement('span');
        osBadge.className = 'badge badge-subtle';
        osBadge.textContent = cmd.os === 'windows' ? 'Windows' : 'macOS';

        var shellBadge = document.createElement('span');
        shellBadge.className = 'badge badge-subtle';
        shellBadge.textContent = cmd.shell;

        meta.appendChild(osBadge);
        meta.appendChild(shellBadge);

        if (cmd.privilege && cmd.privilege !== 'Standard user') {
          var privBadge = document.createElement('span');
          privBadge.className = 'badge badge-warning';
          privBadge.textContent = cmd.privilege;
          meta.appendChild(privBadge);
        }

        head.appendChild(title);
        head.appendChild(meta);

        var desc = document.createElement('p');
        desc.className = 'command-desc';
        desc.textContent = cmd.description;

        var codeRow = document.createElement('div');
        codeRow.className = 'code-row';

        var pre = document.createElement('pre');
        pre.className = 'code-block';
        var code = document.createElement('code');
        code.textContent = cmd.command;
        pre.appendChild(code);

        var copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'btn btn-copy';
        copyBtn.textContent = 'Copy';
        copyBtn.addEventListener('click', function () {
          copyText(cmd.command, copyBtn);
        });

        codeRow.appendChild(pre);
        codeRow.appendChild(copyBtn);

        li.appendChild(head);
        li.appendChild(desc);
        li.appendChild(codeRow);
        ul.appendChild(li);
      });

      groupDiv.appendChild(ul);
      container.appendChild(groupDiv);
    });
  }

  /* ==================== EVENT BINDINGS ==================== */
  function init() {
    renderCollectors();
    renderSymptoms();
    renderScenarioFilters();
    renderCommands();

    el('copy-collector-btn').addEventListener('click', function (evt) {
      var active = data.COLLECTORS.find(function (c) {
        return c.id === state.activeCollectorId;
      });
      if (active) copyText(active.command, evt.currentTarget);
    });

    el('analyze-btn').addEventListener('click', runAnalysis);

    el('sample-win-btn').addEventListener('click', function () {
      state.activeCollectorId = 'win-ps';
      renderCollectors();
      el('sysinfo-input').value = data.SAMPLES.windows;
      runAnalysis();
    });

    el('sample-mac-btn').addEventListener('click', function () {
      state.activeCollectorId = 'mac-term';
      renderCollectors();
      el('sysinfo-input').value = data.SAMPLES.macos;
      runAnalysis();
    });

    el('clear-btn').addEventListener('click', function () {
      el('sysinfo-input').value = '';
      state.selectedSymptoms = {};
      state.lastResult = null;
      renderSymptoms();
      el('results-panel').hidden = true;
    });

    el('copy-report-btn').addEventListener('click', function (evt) {
      if (!state.lastResult) return;
      var md = analyzer.formatReportMarkdown(state.lastResult);
      copyText(md, evt.currentTarget);
    });

    // OS Filter buttons
    var osFilterWrap = el('os-filter');
    osFilterWrap.addEventListener('click', function (evt) {
      var btn = evt.target.closest('.seg-btn');
      if (!btn) return;
      state.cmdOsFilter = btn.getAttribute('data-os') || 'all';
      osFilterWrap.querySelectorAll('.seg-btn').forEach(function (b) {
        b.classList.toggle('is-active', b === btn);
      });
      renderCommands();
    });

    // Search input
    el('cmd-search').addEventListener('input', function (evt) {
      state.cmdSearchQuery = evt.target.value;
      renderCommands();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
