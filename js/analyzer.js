/*
 * Client-side System Info Parser and Diagnostic Engine
 * Parses Windows, macOS, and general hardware/OS telemetry entirely in the browser.
 * No external API calls, no secrets, no telemetry uploaded.
 */
(function (global) {
  'use strict';

  function parseNumber(raw) {
    if (raw === null || raw === undefined) return null;
    var cleaned = String(raw).replace(/,/g, '').trim();
    var val = parseFloat(cleaned);
    return isNaN(val) ? null : val;
  }

  function toGB(value, unit) {
    var n = parseNumber(value);
    if (n === null) return null;
    var u = (unit || 'GB').toLowerCase();
    if (u === 'tb' || u === 'ti' || u === 'tib') return n * 1024;
    if (u === 'gb' || u === 'gi' || u === 'gib' || u === 'g') return n;
    if (u === 'mb' || u === 'mi' || u === 'mib' || u === 'm') return n / 1024;
    if (u === 'kb' || u === 'ki' || u === 'kib' || u === 'k') return n / (1024 * 1024);
    if (u === 'b' || u === 'bytes') return n / (1024 * 1024 * 1024);
    return n;
  }

  function round1(n) {
    return Math.round(n * 10) / 10;
  }

  function parseSystemInfo(rawText) {
    var text = String(rawText || '').trim();
    var lower = text.toLowerCase();

    var profile = {
      osFamily: 'unknown', // 'windows' | 'macos' | 'linux' | 'unknown'
      osName: null,
      osVersion: null,
      osBuild: null,
      architecture: null,
      hardwareModel: null,
      cpu: null,
      cpuLoadPct: null,
      cpuTempC: null,
      totalRamGB: null,
      availRamGB: null,
      usedRamPct: null,
      memFreePct: null,
      swapUsedGB: null,
      swapTotalGB: null,
      disks: [],
      diskMediaType: null,
      diskSmartStatus: null,
      batteryHealthPct: null,
      batteryCycles: null,
      batteryCondition: null,
      uptimeDays: null,
      apipaDetected: false,
      mediaDisconnected: false,
      packetLossDetected: false,
      crashIndicators: [],
      thermalThrottling: false,
      rawLength: text.length
    };

    if (!text) return profile;

    /* -------------------- 1. OS DETECTION -------------------- */
    var winNameMatch = text.match(/OS Name\s*:\s*([^\r\n]+)/i);
    var winVerMatch = text.match(/OS Version\s*:\s*([^\r\n]+)/i);
    var winBuildMatch = text.match(/(?:Build|OsBuildNumber)\s*[:\s]*(\d{4,6})/i);
    var macProdName = text.match(/ProductName\s*:\s*([^\r\n]+)/i);
    var macProdVer = text.match(/ProductVersion\s*:\s*([\d.]+)/i);
    var macBuild = text.match(/BuildVersion\s*:\s*([A-Z0-9]+)/i);

    if (
      winNameMatch ||
      /\bmicrosoft windows\b|\bwindows\s+(?:11|10|8\.1|8|7|server)\b|\bwin32_|\bx64-based pc\b|\bsystem boot time:/i.test(text)
    ) {
      profile.osFamily = 'windows';
      if (winNameMatch) {
        profile.osName = winNameMatch[1].trim();
      } else {
        var inlineWin = text.match(/Windows\s+(?:11|10|8\.1|8|7|Server\s+\d+)(?:\s+(?:Home|Pro|Enterprise|Education))?/i);
        profile.osName = inlineWin ? inlineWin[0].trim() : 'Windows';
      }
      if (winVerMatch) profile.osVersion = winVerMatch[1].trim();
      if (winBuildMatch) profile.osBuild = parseInt(winBuildMatch[1], 10);
    } else if (
      macProdName ||
      /\bmacos\b|\bmac os x\b|\bdarwin\b|\bapple m[1-5]\b|\bmacbook\b|\bimac\b|\bmac mini\b|\bmac studio\b|\b\/system\/volumes\/data\b|\bvm\.swapusage\b/i.test(text)
    ) {
      profile.osFamily = 'macos';
      profile.osName = macProdName ? macProdName[1].trim() : 'macOS';
      if (macProdVer) {
        profile.osVersion = macProdVer[1].trim();
      } else {
        var inlineMac = text.match(/macOS\s+([\d.]+)/i);
        if (inlineMac) profile.osVersion = inlineMac[1].trim();
      }
      if (macBuild) profile.osBuild = macBuild[1].trim();
    } else if (/\bubuntu\b|\bdebian\b|\bfedora\b|\barch linux\b|\blinux\b|\bpretty_name=/i.test(text)) {
      profile.osFamily = 'linux';
      var prettyMatch = text.match(/PRETTY_NAME="?([^"\r\n]+)"?/i);
      profile.osName = prettyMatch ? prettyMatch[1].trim() : 'Linux';
    }

    /* -------------------- 2. ARCHITECTURE & MODEL -------------------- */
    var archMatch = text.match(/(?:System Type|Architecture|OSArchitecture)\s*:\s*([^\r\n]+)/i);
    if (archMatch) {
      profile.architecture = archMatch[1].trim();
    } else if (/\bapple m[1-5]\b|\barm64\b/i.test(text)) {
      profile.architecture = 'ARM64 (Apple Silicon)';
    } else if (/\bx64\b|\bx86_64\b|\b64-bit\b/i.test(text)) {
      profile.architecture = '64-bit (x64)';
    } else if (/\bx86-based\b|\b32-bit\b/i.test(text)) {
      profile.architecture = '32-bit (x86)';
    }

    var modelMatch = text.match(/(?:Model Name|System Model|CsModel)\s*:\s*([^\r\n]+)/i);
    if (modelMatch) profile.hardwareModel = modelMatch[1].trim();

    /* -------------------- 3. CPU, LOAD & TEMPERATURE -------------------- */
    var chipMatch = text.match(/(?:Chip|Processor Name|Processor|Model name)\s*:\s*([^\r\n]+)/i);
    if (chipMatch && !/^\d+\s+Processor/i.test(chipMatch[1].trim())) {
      profile.cpu = chipMatch[1].trim();
    } else {
      var winProcLine = text.match(/\[01\]\s*:\s*([^\r\n]+)/);
      if (winProcLine) profile.cpu = winProcLine[1].trim();
    }
    if (!profile.cpu) {
      var inlineCpu = text.match(/(Apple M[1-5](?:\s+(?:Pro|Max|Ultra))?|Intel\s+Core[^\r\n,;]+|AMD\s+Ryzen[^\r\n,;]+)/i);
      if (inlineCpu) profile.cpu = inlineCpu[1].trim();
    }

    var cpuLoadMatch = text.match(/(?:LoadPercentage|CPU\s*(?:Usage|Load))\s*[:=]?\s*(\d{1,3}(?:\.\d+)?)\s*%/i);
    if (cpuLoadMatch) profile.cpuLoadPct = parseNumber(cpuLoadMatch[1]);

    var tempMatch = text.match(/(?:CPU\s*Temp(?:erature)?|Core\s*Temp|Temp(?:erature)?)\s*[:=]?\s*(\d{2,3}(?:\.\d+)?)\s*(?:°\s*C|C\b)/i);
    if (!tempMatch) {
      tempMatch = text.match(/\b(8\d|9\d|10\d|11\d)\s*(?:°\s*C|C\b)/i);
    }
    if (tempMatch) {
      var parsedTemp = parseNumber(tempMatch[1]);
      if (parsedTemp !== null && parsedTemp >= 30 && parsedTemp <= 125) {
        profile.cpuTempC = parsedTemp;
      }
    }

    if (/cpu_speed_limit\s*=\s*(?:[1-7]\d|[1-9])\b|thermal\s*throttl/i.test(text)) {
      profile.thermalThrottling = true;
    }

    /* -------------------- 4. MEMORY (RAM & SWAP) -------------------- */
    var totalMemMatch = text.match(/Total Physical Memory\s*:\s*([\d,.\s]+)\s*(TB|GB|MB|KB|GiB|MiB)/i);
    if (totalMemMatch) {
      profile.totalRamGB = round1(toGB(totalMemMatch[1], totalMemMatch[2]));
    }
    var availMemMatch = text.match(/Available Physical Memory\s*:\s*([\d,.\s]+)\s*(TB|GB|MB|KB|GiB|MiB)/i);
    if (availMemMatch) {
      profile.availRamGB = round1(toGB(availMemMatch[1], availMemMatch[2]));
    }

    // macOS system_profiler Memory: 16 GB
    if (profile.totalRamGB === null) {
      var macMem = text.match(/(?:^|\n)\s*Memory\s*:\s*([\d.]+)\s*(GB|MB|TB)/i);
      if (macMem) profile.totalRamGB = round1(toGB(macMem[1], macMem[2]));
    }

    // Freeform "8GB RAM" or "16 GB RAM"
    if (profile.totalRamGB === null) {
      var freeformRam = text.match(/\b(\d{1,3}(?:\.\d+)?)\s*(GB|MB)\s*(?:of\s+)?RAM\b/i);
      if (freeformRam) profile.totalRamGB = round1(toGB(freeformRam[1], freeformRam[2]));
    }

    // Freeform available RAM e.g., "1.2 GB free RAM" or "RAM free: 1.5 GB"
    if (profile.availRamGB === null) {
      var freeRamInline = text.match(/(?:free|available)\s+(?:ram|memory)\s*[:=]?\s*([\d.]+)\s*(GB|MB)/i);
      if (freeRamInline) profile.availRamGB = round1(toGB(freeRamInline[1], freeRamInline[2]));
    }

    // macOS memory_pressure
    var memFreePctMatch = text.match(/System-wide memory free percentage\s*:\s*(\d{1,3})%/i);
    if (memFreePctMatch) {
      profile.memFreePct = parseInt(memFreePctMatch[1], 10);
    }

    // Compute used RAM %
    if (profile.totalRamGB && profile.availRamGB !== null && profile.totalRamGB > 0) {
      profile.usedRamPct = Math.round(((profile.totalRamGB - profile.availRamGB) / profile.totalRamGB) * 100);
    }

    // macOS swapusage: total = 8192.00M used = 7120.50M
    var swapMatch = text.match(/vm\.swapusage\s*:[^\r\n]*total\s*=\s*([\d.]+)([MG])[^\r\n]*used\s*=\s*([\d.]+)([MG])/i);
    if (swapMatch) {
      profile.swapTotalGB = round1(toGB(swapMatch[1], swapMatch[2]));
      profile.swapUsedGB = round1(toGB(swapMatch[3], swapMatch[4]));
    } else {
      var genericSwap = text.match(/swap(?:\s*used)?\s*[:=]?\s*([\d.]+)\s*(GB|MB)/i);
      if (genericSwap) {
        profile.swapUsedGB = round1(toGB(genericSwap[1], genericSwap[2]));
      }
    }

    /* -------------------- 5. STORAGE / DISKS -------------------- */
    // Pattern A: PowerShell collector: "Drive C: Free: 9.4 GB / Total: 237.5 GB"
    var driveRegex = /Drive\s+([A-Z]:)\s+Free\s*:\s*([\d.]+)\s*(TB|GB|MB)\s*\/\s*Total\s*:\s*([\d.]+)\s*(TB|GB|MB)/gi;
    var dMatch;
    while ((dMatch = driveRegex.exec(text)) !== null) {
      var freeGB = round1(toGB(dMatch[2], dMatch[3]));
      var totalGB = round1(toGB(dMatch[4], dMatch[5]));
      var usedPct = totalGB > 0 ? Math.round(((totalGB - freeGB) / totalGB) * 100) : null;
      profile.disks.push({
        mount: dMatch[1],
        freeGB: freeGB,
        totalGB: totalGB,
        usedPct: usedPct
      });
    }

    // Pattern B: macOS / Linux df -h lines
    // e.g. /dev/disk3s5  228Gi  215Gi  11Gi  95%  ...  /System/Volumes/Data
    var dfRegex = /^(\/dev\/\S+)\s+([\d.]+)(Ti|Gi|Mi|T|G|M)\s+([\d.]+)(Ti|Gi|Mi|T|G|M)\s+([\d.]+)(Ti|Gi|Mi|T|G|M)\s+(\d{1,3})%[^\r\n]*?(\/\S*)\s*$/gm;
    var dfMatch;
    var seenMounts = {};
    while ((dfMatch = dfRegex.exec(text)) !== null) {
      var mount = dfMatch[9];
      if (mount !== '/' && mount !== '/System/Volumes/Data' && !/^\/Volumes\//.test(mount)) {
        continue;
      }
      if (seenMounts[mount]) continue;
      seenMounts[mount] = true;
      profile.disks.push({
        mount: mount,
        totalGB: round1(toGB(dfMatch[2], dfMatch[3])),
        freeGB: round1(toGB(dfMatch[6], dfMatch[7])),
        usedPct: parseInt(dfMatch[8], 10)
      });
    }

    // Pattern C: Freeform disk mention (e.g. "5 GB free disk", "disk 94% full", "storage: 12GB available")
    if (profile.disks.length === 0) {
      var freeDiskInline = text.match(/(?:disk|storage|ssd|hdd|drive\s*[a-z]?:?)\s*(?:has\s*)?(?:only\s*)?([\d.]+)\s*(GB|MB)\s*(?:free|available|left)/i) ||
        text.match(/\b([\d.]+)\s*(GB|MB)\s*(?:free|available|remaining)\s*(?:on\s*)?(?:disk|storage|ssd|hdd|drive|c:)/i);
      if (freeDiskInline) {
        profile.disks.push({
          mount: 'Primary Drive',
          freeGB: round1(toGB(freeDiskInline[1], freeDiskInline[2])),
          totalGB: null,
          usedPct: null
        });
      } else {
        var diskPctInline = text.match(/(?:disk|storage|drive)\s*(?:is\s*)?(\d{1,3})%\s*(?:full|used)/i);
        if (diskPctInline) {
          profile.disks.push({
            mount: 'Primary Drive',
            freeGB: null,
            totalGB: null,
            usedPct: parseInt(diskPctInline[1], 10)
          });
        }
      }
    }

    // Media type (HDD vs SSD)
    if (/\bMediaType\s*:\s*HDD\b|\bhard\s*disk\s*drive\b|\bspinning\s*hdd\b|\b5400\s*rpm\b|\b7200\s*rpm\b/i.test(text) || /\bhdd\b/i.test(text) && !/\bssd\b|\bnvme\b/i.test(text)) {
      profile.diskMediaType = 'HDD';
    } else if (/\bMediaType\s*:\s*SSD\b|\bSolid State\s*:\s*Yes\b|\bNVMe\b|\bSSD\b/i.test(text)) {
      profile.diskMediaType = 'SSD';
    }

    // SMART / Disk Health
    if (/SMART\s*Status\s*:\s*Failing|HealthStatus\s*:\s*(?:Unhealthy|Warning|Degraded)|PredictFailure\s*:\s*True|smart\s*(?:error|failing|bad)/i.test(text)) {
      profile.diskSmartStatus = 'Failing / Unhealthy';
    } else if (/SMART\s*Status\s*:\s*Verified|HealthStatus\s*:\s*Healthy/i.test(text)) {
      profile.diskSmartStatus = 'Healthy';
    }

    /* -------------------- 6. BATTERY & POWER -------------------- */
    var maxCapPctMatch = text.match(/(?:Maximum Capacity|Battery Health)\s*:\s*(\d{1,3})%/i);
    if (maxCapPctMatch) {
      profile.batteryHealthPct = parseInt(maxCapPctMatch[1], 10);
    } else {
      var designCap = text.match(/DESIGN CAPACITY\s*[:\s]*([\d,]+)\s*mWh/i);
      var fullCap = text.match(/FULL CHARGE CAPACITY\s*[:\s]*([\d,]+)\s*mWh/i);
      if (designCap && fullCap) {
        var dVal = parseNumber(designCap[1]);
        var fVal = parseNumber(fullCap[1]);
        if (dVal && fVal && dVal > 0) {
          profile.batteryHealthPct = Math.round((fVal / dVal) * 100);
        }
      }
    }

    var cycleMatch = text.match(/Cycle\s*Count\s*[:\s]*(\d{1,5})/i);
    if (cycleMatch) profile.batteryCycles = parseInt(cycleMatch[1], 10);

    var condMatch = text.match(/Condition\s*:\s*([^\r\n]+)/i);
    if (condMatch) profile.batteryCondition = condMatch[1].trim();

    /* -------------------- 7. UPTIME -------------------- */
    var uptimeDaysMatch = text.match(/(?:Uptime\s*:\s*|up\s+)(\d+)\s+days?/i);
    if (uptimeDaysMatch) {
      profile.uptimeDays = parseInt(uptimeDaysMatch[1], 10);
    } else {
      var bootMatch = text.match(/System Boot Time\s*:\s*([^\r\n]+)/i);
      if (bootMatch) {
        var parsedDate = Date.parse(bootMatch[1].trim());
        if (!isNaN(parsedDate)) {
          var diffDays = Math.floor((Date.now() - parsedDate) / (1000 * 60 * 60 * 24));
          if (diffDays >= 0 && diffDays < 3650) {
            profile.uptimeDays = diffDays;
          }
        }
      }
    }

    /* -------------------- 8. NETWORK & CRASH PATTERNS -------------------- */
    if (/\b169\.254\.\d{1,3}\.\d{1,3}\b/.test(text)) {
      profile.apipaDetected = true;
    }
    if (/media disconnected/i.test(text)) {
      profile.mediaDisconnected = true;
    }
    if (/100%\s*(?:packet\s*)?loss|request timed out|destination host unreachable/i.test(text)) {
      profile.packetLossDetected = true;
    }

    var crashPatterns = [
      { code: 'MEMORY_MANAGEMENT', label: 'Windows Stop Code: MEMORY_MANAGEMENT' },
      { code: 'IRQL_NOT_LESS_OR_EQUAL', label: 'Windows Stop Code: IRQL_NOT_LESS_OR_EQUAL' },
      { code: 'DPC_WATCHDOG_VIOLATION', label: 'Windows Stop Code: DPC_WATCHDOG_VIOLATION' },
      { code: 'VIDEO_TDR_FAILURE', label: 'Windows Stop Code: VIDEO_TDR_FAILURE' },
      { code: 'CRITICAL_PROCESS_DIED', label: 'Windows Stop Code: CRITICAL_PROCESS_DIED' },
      { code: 'WHEA_UNCORRECTABLE_ERROR', label: 'Windows Stop Code: WHEA_UNCORRECTABLE_ERROR' },
      { code: 'NTFS_FILE_SYSTEM', label: 'Windows Stop Code: NTFS_FILE_SYSTEM' },
      { code: 'INACCESSIBLE_BOOT_DEVICE', label: 'Windows Stop Code: INACCESSIBLE_BOOT_DEVICE' },
      { code: 'KERNEL_POWER', label: 'Unexpected Power Loss (Kernel-Power 41)' },
      { code: 'KERNEL_PANIC', label: 'macOS Kernel Panic' }
    ];

    if (/memory_management/i.test(text)) profile.crashIndicators.push(crashPatterns[0]);
    if (/irql_not_less_or_equal/i.test(text)) profile.crashIndicators.push(crashPatterns[1]);
    if (/dpc_watchdog_violation/i.test(text)) profile.crashIndicators.push(crashPatterns[2]);
    if (/video_tdr_failure|nvlddmkm|amdkmdag/i.test(text)) profile.crashIndicators.push(crashPatterns[3]);
    if (/critical_process_died/i.test(text)) profile.crashIndicators.push(crashPatterns[4]);
    if (/whea_uncorrectable_error/i.test(text)) profile.crashIndicators.push(crashPatterns[5]);
    if (/ntfs_file_system/i.test(text)) profile.crashIndicators.push(crashPatterns[6]);
    if (/inaccessible_boot_device/i.test(text)) profile.crashIndicators.push(crashPatterns[7]);
    if (/kernel-power|event\s*id\s*41/i.test(text)) profile.crashIndicators.push(crashPatterns[8]);
    if (/kernel\s*panic|panic\(cpu|watchdog\s*timeout/i.test(text)) profile.crashIndicators.push(crashPatterns[9]);

    // Check generic BSOD keyword if no specific code matched
    if (profile.crashIndicators.length === 0 && /\bbsod\b|blue screen/i.test(lower)) {
      profile.crashIndicators.push({ code: 'GENERIC_BSOD', label: 'Blue Screen of Death (BSOD) reported' });
    }

    return profile;
  }

  function makeFinding(opts) {
    return {
      severity: opts.severity || 'info', // 'critical' | 'warning' | 'info' | 'ok'
      category: opts.category || 'General',
      title: opts.title,
      metric: opts.metric || '',
      summary: opts.summary,
      steps: opts.steps || [],
      commands: opts.commands || [] // [{ label, shell, command }]
    };
  }

  function diagnose(rawText, selectedSymptoms, preferredOs) {
    var profile = parseSystemInfo(rawText);
    var os = profile.osFamily !== 'unknown' ? profile.osFamily : (preferredOs || 'unknown');
    var findings = [];
    var passed = [];
    var symptoms = Array.isArray(selectedSymptoms) ? selectedSymptoms : [];

    /* ==================== 1. DISK HEALTH / SMART ==================== */
    if (profile.diskSmartStatus === 'Failing / Unhealthy') {
      findings.push(
        makeFinding({
          severity: 'critical',
          category: 'Storage',
          title: 'Storage drive reporting failing health / SMART errors',
          metric: 'SMART: ' + profile.diskSmartStatus,
          summary:
            'A failing SMART status indicates imminent hardware failure. Continued writes can make data recovery impossible.',
          steps: [
            'Back up important files to an external drive or cloud storage immediately.',
            'Avoid running heavy defragmentation or full surface writes on the failing drive.',
            'Inspect drive reliability counters and plan a drive replacement.'
          ],
          commands:
            os === 'macos'
              ? [
                  { label: 'Inspect SMART status', shell: 'Terminal', command: 'diskutil info disk0 | grep -E "Media Name|SMART Status"' },
                  { label: 'Verify APFS volume', shell: 'Terminal', command: 'diskutil verifyVolume /' }
                ]
              : [
                  {
                    label: 'Inspect physical disk reliability',
                    shell: 'PowerShell (Admin)',
                    command: 'Get-PhysicalDisk | Get-StorageReliabilityCounter | Select-Object DeviceId, Wear, ReadErrorsTotal, WriteErrorsTotal, Temperature'
                  }
                ]
        })
      );
    } else if (profile.diskSmartStatus === 'Healthy') {
      passed.push('Drive SMART / health status reported healthy.');
    }

    /* ==================== 2. LOW DISK SPACE ==================== */
    var worstDisk = null;
    profile.disks.forEach(function (d) {
      if (!worstDisk) {
        worstDisk = d;
        return;
      }
      var scoreNew = (d.freeGB !== null && d.freeGB < 15 ? 100 - d.freeGB : 0) + (d.usedPct || 0);
      var scoreOld = (worstDisk.freeGB !== null && worstDisk.freeGB < 15 ? 100 - worstDisk.freeGB : 0) + (worstDisk.usedPct || 0);
      if (scoreNew > scoreOld) worstDisk = d;
    });

    if (worstDisk) {
      var criticallyLowDisk =
        (worstDisk.freeGB !== null && worstDisk.freeGB < 12) ||
        (worstDisk.usedPct !== null && worstDisk.usedPct >= 92);
      var warningLowDisk =
        !criticallyLowDisk &&
        ((worstDisk.freeGB !== null && worstDisk.freeGB < 25) ||
          (worstDisk.usedPct !== null && worstDisk.usedPct >= 85));

      var diskMetricParts = [];
      if (worstDisk.freeGB !== null) diskMetricParts.push(worstDisk.freeGB + ' GB free');
      if (worstDisk.totalGB !== null) diskMetricParts.push(worstDisk.totalGB + ' GB total');
      if (worstDisk.usedPct !== null) diskMetricParts.push(worstDisk.usedPct + '% used');
      var diskMetric = worstDisk.mount + ' (' + diskMetricParts.join(', ') + ')';

      if (criticallyLowDisk || warningLowDisk) {
        findings.push(
          makeFinding({
            severity: criticallyLowDisk ? 'critical' : 'warning',
            category: 'Storage',
            title: criticallyLowDisk ? 'Critically low free disk space' : 'Low free disk space',
            metric: diskMetric,
            summary:
              'Operating systems need at least 15-20% (or 20+ GB) free space for virtual memory swap, system updates, and SSD wear leveling. Full drives cause severe lag, app crashes, and failed OS updates.',
            steps:
              os === 'macos'
                ? [
                    'Check for hidden local Time Machine snapshots consuming System Data.',
                    'Identify the largest folders inside your home directory and ~/Library/Caches.',
                    'Empty Trash and clear old Xcode simulators, Docker images, or Downloads if unused.'
                  ]
                : [
                    'Run Storage Sense or Disk Cleanup (cleanmgr) including "Clean up system files" to remove old Windows Update caches.',
                    'Check Downloads, Desktop, and temporary folders (%TEMP%) for large leftover installers.',
                    'Move large media archives or games to a secondary drive.'
                  ],
            commands:
              os === 'macos'
                ? [
                    { label: 'Find largest folders', shell: 'Terminal', command: 'du -sh ~/* ~/Library/* 2>/dev/null | sort -hr | head -n 20' },
                    { label: 'List local Time Machine snapshots', shell: 'Terminal', command: 'tmutil listlocalsnapshots /' }
                  ]
                : [
                    { label: 'Open Windows Disk Cleanup', shell: 'CMD / PowerShell', command: 'cleanmgr' },
                    {
                      label: 'Check drive free space',
                      shell: 'PowerShell',
                      command: 'Get-Volume | Where-Object DriveLetter | Select-Object DriveLetter, @{N="Free_GB";E={[math]::Round($_.SizeRemaining/1GB,2)}}, @{N="Total_GB";E={[math]::Round($_.Size/1GB,2)}}'
                    }
                  ]
          })
        );
      } else {
        passed.push('Primary storage free space is healthy (' + diskMetric + ').');
      }
    }

    /* ==================== 3. LEGACY HDD BOTTLENECK ==================== */
    if (profile.diskMediaType === 'HDD') {
      findings.push(
        makeFinding({
          severity: 'warning',
          category: 'Storage',
          title: 'Mechanical Hard Drive (HDD) detected',
          metric: 'MediaType: HDD',
          summary:
            'Running Windows 10/11 or modern macOS on a spinning HDD causes 100% disk utilization spikes, slow boot times (1-3+ minutes), and sluggish app launches.',
          steps: [
            'Verify whether the OS boot drive itself is the HDD or only a secondary data drive.',
            'If the OS boots from an HDD, upgrading to a SATA SSD or NVMe SSD is the single highest-impact performance fix.',
            'Until upgraded, disable unnecessary startup apps and search indexing on secondary folders.'
          ],
          commands:
            os === 'windows'
              ? [
                  {
                    label: 'Check media type of all drives',
                    shell: 'PowerShell',
                    command: 'Get-PhysicalDisk | Select-Object FriendlyName, MediaType, BusType, HealthStatus'
                  }
                ]
              : []
        })
      );
    }

    /* ==================== 4. MEMORY CAPACITY & PRESSURE ==================== */
    if (profile.totalRamGB !== null) {
      if (profile.totalRamGB <= 4.5) {
        findings.push(
          makeFinding({
            severity: 'critical',
            category: 'Memory',
            title: 'Very low total RAM (' + profile.totalRamGB + ' GB)',
            metric: profile.totalRamGB + ' GB total',
            summary:
              'Modern Windows 10/11 and macOS systems require at least 8 GB of RAM for basic multitasking and 16 GB for smooth everyday workloads. At 4 GB, the system constantly pages to disk.',
            steps: [
              'Close unused browser tabs and enable Memory Saver / Sleeping Tabs in your browser.',
              'Disable non-essential startup applications.',
              'Check if your device supports a RAM upgrade to 16 GB.'
            ],
            commands:
              os === 'macos'
                ? [{ label: 'Inspect top RAM processes', shell: 'Terminal', command: 'top -l 1 -o mem -n 15 -stats pid,command,cpu,mem' }]
                : [
                    {
                      label: 'Inspect top RAM processes',
                      shell: 'PowerShell',
                      command: 'Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 15 Name, @{N="RAM_MB";E={[math]::Round($_.WorkingSet64/1MB,1)}}'
                    }
                  ]
          })
        );
      } else if (profile.totalRamGB <= 8.5) {
        findings.push(
          makeFinding({
            severity: 'info',
            category: 'Memory',
            title: '8 GB total RAM may bottleneck multitasking',
            metric: profile.totalRamGB + ' GB total',
            summary:
              '8 GB is workable for light browsing, but running multiple browser tabs alongside Electron apps (Slack, VS Code, Discord) or VMs will quickly push memory into disk swap.',
            steps: [
              'Monitor top memory consumers when slowdowns occur.',
              'Enable browser tab sleeping and trim background login items.'
            ],
            commands:
              os === 'macos'
                ? [{ label: 'Check memory pressure & swap', shell: 'Terminal', command: 'memory_pressure | grep -E "System-wide"; sysctl vm.swapusage' }]
                : [
                    {
                      label: 'List top memory consumers',
                      shell: 'PowerShell',
                      command: 'Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 10 Name, @{N="RAM_MB";E={[math]::Round($_.WorkingSet64/1MB,1)}}'
                    }
                  ]
          })
        );
      } else {
        passed.push('Total RAM capacity is adequate (' + profile.totalRamGB + ' GB).');
      }
    }

    var highMemPressure =
      (profile.usedRamPct !== null && profile.usedRamPct >= 85) ||
      (profile.availRamGB !== null && profile.availRamGB < 1.5) ||
      (profile.memFreePct !== null && profile.memFreePct <= 20) ||
      (profile.swapUsedGB !== null && profile.swapUsedGB >= 4);

    if (highMemPressure) {
      var memDetails = [];
      if (profile.availRamGB !== null) memDetails.push(profile.availRamGB + ' GB available');
      if (profile.usedRamPct !== null) memDetails.push(profile.usedRamPct + '% used');
      if (profile.memFreePct !== null) memDetails.push(profile.memFreePct + '% system-wide free');
      if (profile.swapUsedGB !== null) memDetails.push(profile.swapUsedGB + ' GB swap in use');

      findings.push(
        makeFinding({
          severity:
            (profile.usedRamPct !== null && profile.usedRamPct >= 92) ||
            (profile.memFreePct !== null && profile.memFreePct <= 12) ||
            (profile.swapUsedGB !== null && profile.swapUsedGB >= 6)
              ? 'critical'
              : 'warning',
          category: 'Memory',
          title: 'High memory pressure / heavy swap usage',
          metric: memDetails.join(' | '),
          summary:
            'Your system has very little free physical memory and is relying heavily on disk swap/pagefile. This causes UI stuttering, beachballs/freezes, and increased SSD wear.',
          steps: [
            'Run the top-memory command below to spot apps leaking memory (browsers, Electron apps, IDE language servers).',
            'Quit and reopen long-running apps or restart the system to flush leaked memory.',
            'Reduce background startup agents and browser extensions.'
          ],
          commands:
            os === 'macos'
              ? [
                  { label: 'Top 15 memory consumers', shell: 'Terminal', command: 'top -l 1 -o mem -n 15 -stats pid,command,cpu,mem,state' },
                  { label: 'Check swap usage', shell: 'Terminal', command: 'sysctl vm.swapusage' }
                ]
              : [
                  {
                    label: 'Top 15 memory consumers',
                    shell: 'PowerShell',
                    command: 'Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 15 Name, Id, @{N="RAM_MB";E={[math]::Round($_.WorkingSet64/1MB,1)}}'
                  }
                ]
        })
      );
    } else if (profile.availRamGB !== null || profile.memFreePct !== null) {
      passed.push('Active memory pressure looks normal.');
    }

    /* ==================== 5. OUTDATED / END-OF-LIFE OS ==================== */
    if (os === 'windows') {
      var isWin78 = /windows\s*(?:7|8\.1|8)\b/i.test(profile.osName || '');
      var isWin10 = /windows\s*10\b/i.test(profile.osName || '') || (profile.osBuild && profile.osBuild >= 10240 && profile.osBuild < 22000);
      var isOldWin11 = profile.osBuild && profile.osBuild >= 22000 && profile.osBuild < 22631;

      if (isWin78) {
        findings.push(
          makeFinding({
            severity: 'critical',
            category: 'Operating System',
            title: 'Unsupported Windows version (' + (profile.osName || 'Legacy Windows') + ')',
            metric: profile.osName || 'Legacy Windows',
            summary:
              'Windows 7 and 8/8.1 no longer receive security patches, modern browser support, or current hardware drivers.',
            steps: [
              'Back up all personal data before upgrading.',
              'Migrate to a supported Windows 11 installation (or a supported Linux distribution if hardware is incompatible).'
            ],
            commands: []
          })
        );
      } else if (isWin10) {
        findings.push(
          makeFinding({
            severity: 'warning',
            category: 'Operating System',
            title: 'Windows 10 has reached End of Support',
            metric: (profile.osName || 'Windows 10') + (profile.osBuild ? ' (Build ' + profile.osBuild + ')' : ''),
            summary:
              'Standard Windows 10 support ended in October 2025. Without Extended Security Updates (ESU) or an upgrade to Windows 11, the system misses security patches and newer driver fixes.',
            steps: [
              'Check Windows 11 hardware eligibility (TPM 2.0, Secure Boot, supported CPU) via Settings > Windows Update.',
              'Verify whether Extended Security Updates (ESU) are active if staying on Windows 10.',
              'Ensure latest cumulative updates and hardware drivers are installed.'
            ],
            commands: [
              {
                label: 'Check recent installed updates',
                shell: 'PowerShell',
                command: 'Get-HotFix | Sort-Object InstalledOn -Descending | Select-Object -First 10 HotFixID, InstalledOn'
              },
              { label: 'Check TPM status', shell: 'PowerShell (Admin)', command: 'Get-Tpm | Select-Object TpmPresent, TpmReady' }
            ]
          })
        );
      } else if (isOldWin11) {
        findings.push(
          makeFinding({
            severity: 'warning',
            category: 'Operating System',
            title: 'Outdated Windows 11 feature build',
            metric: 'Build ' + profile.osBuild,
            summary: 'Older Windows 11 builds (21H2/22H2) no longer receive regular security and stability updates.',
            steps: [
              'Open Settings > Windows Update and install the latest Windows 11 feature update.',
              'Ensure at least 25 GB of free disk space before upgrading.'
            ],
            commands: []
          })
        );
      } else if (profile.osName) {
        passed.push('Windows version detected: ' + profile.osName + (profile.osBuild ? ' (Build ' + profile.osBuild + ')' : '') + '.');
      }
    } else if (os === 'macos' && profile.osVersion) {
      var majorVer = parseInt(profile.osVersion.split('.')[0], 10);
      if (!isNaN(majorVer) && majorVer <= 13) {
        findings.push(
          makeFinding({
            severity: majorVer <= 11 ? 'critical' : 'warning',
            category: 'Operating System',
            title: 'Outdated macOS version (' + profile.osVersion + ')',
            metric: 'macOS ' + profile.osVersion,
            summary:
              'Older macOS releases lose security updates and fail to run current browsers, developer tools, and App Store updates.',
            steps: [
              'Back up with Time Machine before upgrading.',
              'Check available macOS updates via System Settings > General > Software Update or Terminal.'
            ],
            commands: [{ label: 'Check available macOS updates', shell: 'Terminal', command: 'softwareupdate -l' }]
          })
        );
      } else if (!isNaN(majorVer)) {
        passed.push('macOS version is current enough for active support (macOS ' + profile.osVersion + ').');
      }
    }

    /* ==================== 6. BATTERY HEALTH & CYCLES ==================== */
    var batteryServiceNeeded =
      profile.batteryCondition && /service|replace|check|poor/i.test(profile.batteryCondition);
    var lowBatteryHealth = profile.batteryHealthPct !== null && profile.batteryHealthPct < 80;
    var highCycles =
      profile.batteryCycles !== null &&
      ((os === 'macos' && profile.batteryCycles >= 800) || (os !== 'macos' && profile.batteryCycles >= 500));

    if (batteryServiceNeeded || lowBatteryHealth || highCycles) {
      var batParts = [];
      if (profile.batteryHealthPct !== null) batParts.push('Health: ' + profile.batteryHealthPct + '%');
      if (profile.batteryCycles !== null) batParts.push('Cycles: ' + profile.batteryCycles);
      if (profile.batteryCondition) batParts.push('Condition: ' + profile.batteryCondition);

      findings.push(
        makeFinding({
          severity:
            (profile.batteryHealthPct !== null && profile.batteryHealthPct < 70) ||
            (profile.batteryCondition && /replace now/i.test(profile.batteryCondition))
              ? 'critical'
              : 'warning',
          category: 'Battery & Power',
          title: 'Battery degradation detected',
          metric: batParts.join(' | '),
          summary:
            'Lithium-ion batteries below 80% original capacity hold noticeably less charge and can trigger sudden shutdowns or CPU power throttling under load.',
          steps: [
            'Check which apps consume the most energy in the background.',
            'Enable Optimized Battery Charging (macOS) or Battery Limit in OEM software (Windows) to slow further wear.',
            'Plan a battery replacement if runtime no longer meets your needs or the laptop shuts off unexpectedly.'
          ],
          commands:
            os === 'macos'
              ? [
                  {
                    label: 'Check battery details',
                    shell: 'Terminal',
                    command: 'system_profiler SPPowerDataType | grep -E "Cycle Count|Condition|Maximum Capacity|Wattage"'
                  },
                  { label: 'Find apps blocking sleep', shell: 'Terminal', command: 'pmset -g assertions' }
                ]
              : [
                  {
                    label: 'Generate detailed battery report',
                    shell: 'PowerShell',
                    command: 'powercfg /batteryreport /output "$env:USERPROFILE\\Desktop\\battery-report.html"'
                  }
                ]
        })
      );
    } else if (profile.batteryHealthPct !== null || profile.batteryCondition) {
      passed.push(
        'Battery health looks normal' +
          (profile.batteryHealthPct !== null ? ' (' + profile.batteryHealthPct + '%)' : '') +
          '.'
      );
    }

    /* ==================== 7. EXCESSIVE UPTIME ==================== */
    if (profile.uptimeDays !== null) {
      if (profile.uptimeDays >= 14) {
        findings.push(
          makeFinding({
            severity: 'warning',
            category: 'Stability',
            title: 'Long system uptime without a clean restart (' + profile.uptimeDays + ' days)',
            metric: profile.uptimeDays + ' days since last boot',
            summary:
              os === 'windows'
                ? 'Windows Fast Startup hibernates the kernel when you click "Shut down", so uptime can stay high for weeks. Long uptimes accumulate memory leaks, pending security updates, and driver glitches.'
                : 'Running for weeks without restarting allows background daemons to leak memory and leaves pending system updates unapplied.',
            steps:
              os === 'windows'
                ? [
                    'Save your work and use "Restart" (not "Shut down") or run shutdown /r /t 0 for a full kernel reset.',
                    'Check Windows Update after restarting.'
                  ]
                : ['Save your work and perform a full Restart from the Apple menu.'],
            commands:
              os === 'windows'
                ? [{ label: 'Force full clean restart', shell: 'CMD / PowerShell', command: 'shutdown /r /t 0' }]
                : [{ label: 'Check uptime', shell: 'Terminal', command: 'uptime' }]
          })
        );
      } else {
        passed.push('System uptime is reasonable (' + profile.uptimeDays + ' days).');
      }
    }

    /* ==================== 8. CPU LOAD & THERMAL ==================== */
    if ((profile.cpuTempC !== null && profile.cpuTempC >= 82) || profile.thermalThrottling) {
      findings.push(
        makeFinding({
          severity: profile.cpuTempC !== null && profile.cpuTempC >= 92 ? 'critical' : 'warning',
          category: 'Thermal & CPU',
          title: 'High CPU temperature or thermal throttling detected',
          metric:
            (profile.cpuTempC !== null ? profile.cpuTempC + ' C' : '') +
            (profile.thermalThrottling ? (profile.cpuTempC ? ' | ' : '') + 'Throttling active' : ''),
          summary:
            'Sustained high temperatures force the CPU to reduce clock speed (thermal throttling), causing sudden frame drops, slowness, and loud fan noise.',
          steps: [
            'Check for runaway background processes pegging CPU usage.',
            'Ensure intake and exhaust vents are unobstructed on a hard, flat surface.',
            'Clean dust from fans/heatsinks; on devices older than 3-4 years, consider repasting the CPU/GPU.'
          ],
          commands:
            os === 'macos'
              ? [
                  { label: 'Check thermal throttle state', shell: 'Terminal', command: 'pmset -g therm' },
                  { label: 'Top 15 CPU processes', shell: 'Terminal', command: 'top -l 1 -o cpu -n 15 -stats pid,command,cpu,mem' }
                ]
              : [
                  {
                    label: 'Check CPU load and top processes',
                    shell: 'PowerShell',
                    command: 'Get-Process | Sort-Object CPU -Descending | Select-Object -First 15 Name, Id, CPU'
                  }
                ]
        })
      );
    } else if (profile.cpuLoadPct !== null && profile.cpuLoadPct >= 85) {
      findings.push(
        makeFinding({
          severity: 'warning',
          category: 'Thermal & CPU',
          title: 'High CPU utilization (' + profile.cpuLoadPct + '%)',
          metric: 'CPU Load: ' + profile.cpuLoadPct + '%',
          summary: 'Sustained CPU usage above 85% causes stuttering, high fan noise, and rapid battery drain.',
          steps: [
            'Identify which process is holding the CPU at high usage.',
            'Check if Windows Update, Defender scan, or macOS Spotlight indexing (mds_stores) is running.'
          ],
          commands:
            os === 'macos'
              ? [{ label: 'Top CPU processes', shell: 'Terminal', command: 'top -l 1 -o cpu -n 15 -stats pid,command,cpu,mem' }]
              : [
                  {
                    label: 'Top CPU processes',
                    shell: 'PowerShell',
                    command: 'Get-Process | Sort-Object CPU -Descending | Select-Object -First 15 Name, Id, CPU'
                  }
                ]
        })
      );
    }

    /* ==================== 9. NETWORK ISSUES ==================== */
    if (profile.apipaDetected || profile.mediaDisconnected || profile.packetLossDetected) {
      var netSignals = [];
      if (profile.apipaDetected) netSignals.push('169.254.x.x APIPA IP (DHCP failure)');
      if (profile.mediaDisconnected) netSignals.push('Adapter reports Media Disconnected');
      if (profile.packetLossDetected) netSignals.push('Packet loss / timeouts detected');

      findings.push(
        makeFinding({
          severity: profile.apipaDetected || profile.packetLossDetected ? 'critical' : 'warning',
          category: 'Network',
          title: 'Network connectivity or DHCP problem detected',
          metric: netSignals.join(' | '),
          summary: profile.apipaDetected
            ? 'An IP address starting with 169.254.x.x means your device could not obtain a valid IP from your router (DHCP failure), resulting in no internet access.'
            : 'Your network output indicates disconnected media or dropped packets between your machine and the gateway/DNS.',
          steps: [
            'Restart your router/modem and reconnect to the Wi-Fi network or reseat the Ethernet cable.',
            'Flush DNS and renew your DHCP lease using the commands below.',
            'If DHCP still fails on Windows, reset Winsock and TCP/IP and restart.'
          ],
          commands:
            os === 'macos'
              ? [
                  { label: 'Flush macOS DNS cache', shell: 'Terminal', command: 'sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder' },
                  { label: 'Inspect hardware ports & DNS', shell: 'Terminal', command: 'networksetup -listallhardwareports; scutil --dns | grep nameserver | head -n 10' }
                ]
              : [
                  { label: 'Flush DNS & renew IP', shell: 'CMD / PowerShell (Admin)', command: 'ipconfig /flushdns && ipconfig /release && ipconfig /renew' },
                  { label: 'Reset TCP/IP & Winsock (restart after)', shell: 'CMD / PowerShell (Admin)', command: 'netsh winsock reset && netsh int ip reset' }
                ]
        })
      );
    }

    /* ==================== 10. CRASHES / BSOD / KERNEL PANIC ==================== */
    profile.crashIndicators.forEach(function (crash) {
      var steps = [];
      var cmds = [];

      if (crash.code === 'MEMORY_MANAGEMENT') {
        steps = [
          'Run Windows Memory Diagnostic (mdsched.exe) or MemTest86 to test for faulty RAM sticks.',
          'Check for BIOS/UEFI updates and disable unstable XMP/DOCP RAM overclock profiles temporarily.',
          'Run DISM and SFC to repair any OS files corrupted by bad memory writes.'
        ];
        cmds = [
          { label: 'Launch Windows Memory Diagnostic', shell: 'CMD / PowerShell', command: 'mdsched.exe' },
          { label: 'Repair Windows system files', shell: 'CMD / PowerShell (Admin)', command: 'DISM /Online /Cleanup-Image /RestoreHealth && sfc /scannow' }
        ];
      } else if (crash.code === 'VIDEO_TDR_FAILURE') {
        steps = [
          'Perform a clean reinstall of your GPU driver (NVIDIA, AMD, or Intel).',
          'Check GPU temperatures and power cables if on a desktop.',
          'Disable hardware acceleration temporarily in browsers/Discord to test stability.'
        ];
        cmds = [
          {
            label: 'Check GPU driver version',
            shell: 'PowerShell',
            command: 'Get-CimInstance Win32_VideoController | Select-Object Name, DriverVersion, DriverDate, Status'
          }
        ];
      } else if (crash.code === 'WHEA_UNCORRECTABLE_ERROR') {
        steps = [
          'WHEA indicates a hardware-level error (CPU, voltage/overclock, NVMe SSD, or motherboard).',
          'Reset BIOS/UEFI settings to defaults (remove CPU undervolt or overclock).',
          'Inspect NVMe SSD firmware and SMART health, and check CPU temperatures.'
        ];
        cmds = [
          {
            label: 'Check recent WHEA events',
            shell: 'PowerShell',
            command: 'Get-WinEvent -FilterHashtable @{LogName="System"; ProviderName="*WHEA*"} -MaxEvents 10 | Format-List TimeCreated, Id, Message'
          }
        ];
      } else if (crash.code === 'KERNEL_PANIC') {
        steps = [
          'Open the latest .ips or .panic file in /Library/Logs/DiagnosticReports to identify the faulting driver or subsystem.',
          'Disconnect third-party USB hubs, docks, or external drives to rule out peripheral panics.',
          'Update macOS and uninstall outdated kernel extensions (kexts) or VPN/antivirus drivers.'
        ];
        cmds = [
          { label: 'List latest panic logs', shell: 'Terminal', command: 'ls -lt /Library/Logs/DiagnosticReports | head -n 15' },
          { label: 'Check shutdown cause codes', shell: 'Terminal', command: 'log show --predicate \'eventMessage contains "Previous shutdown cause"\' --last 24h' }
        ];
      } else {
        steps = [
          'Inspect recent System Event Log errors and C:\\Windows\\Minidump files to identify the exact faulting driver (.sys).',
          'Update chipset, storage, network, and GPU drivers from your laptop/motherboard manufacturer.',
          'Run DISM and SFC to repair corrupted Windows system files.'
        ];
        cmds = [
          { label: 'Repair Windows system files', shell: 'CMD / PowerShell (Admin)', command: 'DISM /Online /Cleanup-Image /RestoreHealth && sfc /scannow' },
          {
            label: 'Inspect last 15 critical/error events',
            shell: 'PowerShell',
            command: 'Get-WinEvent -FilterHashtable @{LogName="System"; Level=1,2} -MaxEvents 15 | Select-Object TimeCreated, Id, ProviderName, Message | Format-List'
          }
        ];
      }

      findings.push(
        makeFinding({
          severity: 'critical',
          category: 'Crash Diagnostics',
          title: crash.label,
          metric: crash.code,
          summary: 'Crash signature detected in pasted output. Addressing the underlying driver, storage, or memory fault prevents repeated data loss.',
          steps: steps,
          commands: cmds
        })
      );
    });

    /* ==================== 11. 32-BIT ARCHITECTURE NOTICE ==================== */
    if (profile.architecture && /32-bit|x86-based/i.test(profile.architecture)) {
      findings.push(
        makeFinding({
          severity: 'warning',
          category: 'Architecture',
          title: '32-bit operating system detected',
          metric: profile.architecture,
          summary: 'A 32-bit OS cannot use more than ~3.5-4 GB of RAM and cannot run modern 64-bit applications.',
          steps: [
            'Verify if your CPU is 64-bit capable; if so, plan a clean 64-bit OS installation after backing up your data.'
          ],
          commands: []
        })
      );
    }

    /* ==================== 12. SELECTED SYMPTOM PLAYBOOKS ==================== */
    var symptomGuides = buildSymptomFindings(symptoms, os);
    symptomGuides.forEach(function (item) {
      findings.push(item);
    });

    /* ==================== 13. FALLBACK IF NOTHING DETECTED ==================== */
    if (findings.length === 0 && passed.length === 0) {
      findings.push(
        makeFinding({
          severity: 'info',
          category: 'Input Needed',
          title: 'Not enough structured system metrics detected',
          metric: 'Unrecognized format',
          summary:
            'Your input did not contain recognized OS, RAM, storage, battery, or error fields. Run one of the Quick Collect commands above for Windows or macOS and paste the output here, or select one of the symptom checkboxes.',
          steps: [
            'Copy the Windows (PowerShell / CMD) or macOS (Terminal) collector command from Step 1.',
            'Run it on your machine and paste the full text output into the analyzer box.',
            'Optionally check any symptoms you are experiencing for tailored troubleshooting commands.'
          ],
          commands: []
        })
      );
    }

    // Sort by severity: critical -> warning -> info -> ok
    var rank = { critical: 1, warning: 2, info: 3, ok: 4 };
    findings.sort(function (a, b) {
      return (rank[a.severity] || 9) - (rank[b.severity] || 9);
    });

    return {
      profile: profile,
      resolvedOs: os,
      findings: findings,
      passed: passed
    };
  }

  function buildSymptomFindings(symptoms, os) {
    var list = [];
    var isMac = os === 'macos';
    var isWin = os === 'windows';

    symptoms.forEach(function (sym) {
      if (sym === 'slow-general') {
        list.push(
          makeFinding({
            severity: 'info',
            category: 'Symptom Guide',
            title: 'Troubleshooting general slowness and lag',
            metric: 'Selected symptom',
            summary: 'General slowness is usually caused by RAM exhaustion/swap, high background CPU load, thermal throttling, or a nearly full / HDD boot drive.',
            steps: [
              'Check top CPU and memory processes to rule out a single runaway app.',
              'Ensure at least 15-20% free disk space on your primary drive.',
              'Perform a full clean restart if uptime exceeds a week.'
            ],
            commands: isMac
              ? [
                  { label: 'Top CPU & RAM snapshot', shell: 'Terminal', command: 'top -l 1 -o cpu -n 10 -stats pid,command,cpu,mem' },
                  { label: 'Check memory pressure', shell: 'Terminal', command: 'memory_pressure | grep "System-wide"; sysctl vm.swapusage' }
                ]
              : [
                  {
                    label: 'Top RAM consumers',
                    shell: 'PowerShell',
                    command: 'Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 10 Name, @{N="RAM_MB";E={[math]::Round($_.WorkingSet64/1MB,1)}}, CPU'
                  },
                  {
                    label: 'Check disk type and health',
                    shell: 'PowerShell',
                    command: 'Get-PhysicalDisk | Select-Object FriendlyName, MediaType, HealthStatus'
                  }
                ]
          })
        );
      } else if (sym === 'slow-boot') {
        list.push(
          makeFinding({
            severity: 'info',
            category: 'Symptom Guide',
            title: 'Fixing slow startup / boot times',
            metric: 'Selected symptom',
            summary: 'Excessive login items, background updaters, and failing storage drives are the main causes of slow boots.',
            steps: isMac
              ? [
                  'Review System Settings > General > Login Items and disable non-essential background apps.',
                  'Inspect ~/Library/LaunchAgents and /Library/LaunchAgents for leftover software agents.',
                  'Verify boot disk health with diskutil verifyVolume /.'
                ]
              : [
                  'Open Task Manager > Startup Apps and disable high-impact items you do not need at boot.',
                  'Check if Windows is installed on a mechanical HDD instead of an SSD.',
                  'Run DISM and SFC if boot stalls on a spinning circle.'
                ],
            commands: isMac
              ? [
                  { label: 'List LaunchAgents & Daemons', shell: 'Terminal', command: 'ls -la ~/Library/LaunchAgents /Library/LaunchAgents' },
                  { label: 'Verify boot volume', shell: 'Terminal', command: 'diskutil verifyVolume /' }
                ]
              : [
                  {
                    label: 'List startup programs',
                    shell: 'PowerShell',
                    command: 'Get-CimInstance Win32_StartupCommand | Select-Object Name, Command, Location'
                  }
                ]
          })
        );
      } else if (sym === 'overheating') {
        list.push(
          makeFinding({
            severity: 'info',
            category: 'Symptom Guide',
            title: 'Reducing high fan noise and overheating',
            metric: 'Selected symptom',
            summary: 'Constant fan spin comes from stuck background tasks, blocked vents, high ambient heat, or dried thermal paste.',
            steps: [
              'Identify if a browser tab, indexer (mds_stores / SearchIndexer), or updater is holding CPU high.',
              'Use the laptop on a flat surface so intake vents are not blocked by fabric.',
              'Check thermal throttle status and clean dust from vents.'
            ],
            commands: isMac
              ? [
                  { label: 'Check thermal throttling', shell: 'Terminal', command: 'pmset -g therm' },
                  { label: 'Top 10 CPU processes', shell: 'Terminal', command: 'top -l 1 -o cpu -n 10 -stats pid,command,cpu,mem' }
                ]
              : [
                  {
                    label: 'Check CPU load & top processes',
                    shell: 'PowerShell',
                    command: 'Get-CimInstance Win32_Processor | Select-Object Name, LoadPercentage; Get-Process | Sort-Object CPU -Descending | Select-Object -First 10 Name, CPU'
                  }
                ]
          })
        );
      } else if (sym === 'battery-drain') {
        list.push(
          makeFinding({
            severity: 'info',
            category: 'Symptom Guide',
            title: 'Diagnosing rapid battery drain',
            metric: 'Selected symptom',
            summary: 'Fast drain is typically driven by degraded battery capacity (<80%), wake-locks preventing sleep, or high screen brightness / GPU wakeups.',
            steps: [
              'Inspect battery full-charge capacity vs original design capacity.',
              'Check for apps preventing sleep or waking the laptop with the lid closed.',
              'Lower display brightness and close unused Electron/browser apps on battery.'
            ],
            commands: isMac
              ? [
                  {
                    label: 'Check battery health & cycles',
                    shell: 'Terminal',
                    command: 'system_profiler SPPowerDataType | grep -E "Cycle Count|Condition|Maximum Capacity"'
                  },
                  { label: 'Check active sleep blockers', shell: 'Terminal', command: 'pmset -g assertions' }
                ]
              : [
                  {
                    label: 'Generate battery report',
                    shell: 'PowerShell',
                    command: 'powercfg /batteryreport /output "$env:USERPROFILE\\Desktop\\battery-report.html"'
                  },
                  {
                    label: 'Generate sleep drain study',
                    shell: 'PowerShell (Admin)',
                    command: 'powercfg /sleepstudy /output "$env:USERPROFILE\\Desktop\\sleep-study.html"'
                  }
                ]
          })
        );
      } else if (sym === 'low-storage') {
        list.push(
          makeFinding({
            severity: 'info',
            category: 'Symptom Guide',
            title: 'Reclaiming storage space safely',
            metric: 'Selected symptom',
            summary: 'Hidden caches, local snapshots, old OS installers, and developer build artifacts often consume tens of gigabytes silently.',
            steps: isMac
              ? [
                  'List top folders in your home directory and ~/Library.',
                  'Check and prune local Time Machine snapshots if System Data is huge.',
                  'Clear unused package caches (Homebrew, npm, pip, Docker, Xcode DerivedData).'
                ]
              : [
                  'Run cleanmgr (Disk Cleanup) and select "Clean up system files".',
                  'Review Settings > System > Storage to find large apps and temporary files.',
                  'Check %TEMP% and Downloads for large forgotten installers.'
                ],
            commands: isMac
              ? [
                  { label: 'Largest folders in home', shell: 'Terminal', command: 'du -sh ~/* ~/Library/* 2>/dev/null | sort -hr | head -n 20' },
                  { label: 'List local snapshots', shell: 'Terminal', command: 'tmutil listlocalsnapshots /' }
                ]
              : [
                  { label: 'Launch Disk Cleanup', shell: 'CMD / PowerShell', command: 'cleanmgr' },
                  {
                    label: 'Check free space on all volumes',
                    shell: 'PowerShell',
                    command: 'Get-Volume | Where-Object DriveLetter | Select-Object DriveLetter, @{N="Free_GB";E={[math]::Round($_.SizeRemaining/1GB,2)}}, @{N="Total_GB";E={[math]::Round($_.Size/1GB,2)}}'
                  }
                ]
          })
        );
      } else if (sym === 'wifi-drops') {
        list.push(
          makeFinding({
            severity: 'info',
            category: 'Symptom Guide',
            title: 'Fixing Wi-Fi disconnects and slow network',
            metric: 'Selected symptom',
            summary: 'Frequent drops usually trace back to weak 5 GHz signal, stale DNS/DHCP leases, VPN conflicts, or outdated Wi-Fi drivers.',
            steps: [
              'Check Wi-Fi signal strength and link speed.',
              'Flush DNS cache and renew your IP address.',
              isWin
                ? 'Disable "Allow the computer to turn off this device to save power" on your Wi-Fi adapter in Device Manager.'
                : 'Test toggling Private Wi-Fi Address or switching DNS to 1.1.1.1 / 8.8.8.8.'
            ],
            commands: isMac
              ? [
                  { label: 'Check Wi-Fi signal details', shell: 'Terminal', command: 'system_profiler SPAirPortDataType | grep -A 18 "Current Network Information"' },
                  { label: 'Flush DNS cache', shell: 'Terminal', command: 'sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder' }
                ]
              : [
                  { label: 'Check Wi-Fi signal & speed', shell: 'CMD / PowerShell', command: 'netsh wlan show interfaces' },
                  { label: 'Flush DNS & renew IP', shell: 'CMD / PowerShell (Admin)', command: 'ipconfig /flushdns && ipconfig /release && ipconfig /renew' }
                ]
          })
        );
      } else if (sym === 'crashes') {
        list.push(
          makeFinding({
            severity: 'info',
            category: 'Symptom Guide',
            title: 'Investigating freezes, crashes, or BSOD / panics',
            metric: 'Selected symptom',
            summary: 'System logs record the exact driver, process, or hardware event right before a crash.',
            steps: isMac
              ? [
                  'Inspect recent crash and kernel panic reports in DiagnosticReports.',
                  'Check previous shutdown cause codes for hardware/power faults.',
                  'Verify boot volume integrity and update macOS.'
                ]
              : [
                  'Pull the last 20 critical/error entries from the Windows System Event Log.',
                  'Check C:\\Windows\\Minidump for BSOD dump files.',
                  'Run DISM and SFC to repair corrupted OS system files.'
                ],
            commands: isMac
              ? [
                  { label: 'List crash & panic logs', shell: 'Terminal', command: 'ls -lt /Library/Logs/DiagnosticReports ~/Library/Logs/DiagnosticReports 2>/dev/null | head -n 20' },
                  { label: 'Previous shutdown causes', shell: 'Terminal', command: 'log show --predicate \'eventMessage contains "Previous shutdown cause"\' --last 24h' }
                ]
              : [
                  {
                    label: 'Last 20 System error events',
                    shell: 'PowerShell',
                    command: 'Get-WinEvent -FilterHashtable @{LogName="System"; Level=1,2} -MaxEvents 20 | Select-Object TimeCreated, Id, ProviderName, Message | Format-List'
                  },
                  { label: 'Repair Windows system files', shell: 'CMD / PowerShell (Admin)', command: 'DISM /Online /Cleanup-Image /RestoreHealth && sfc /scannow' }
                ]
          })
        );
      }
    });

    return list;
  }

  function formatReportMarkdown(result) {
    var lines = [];
    var p = result.profile;
    lines.push('# System Info Diagnostic Report');
    lines.push('');
    lines.push('## Detected Summary');
    if (p.osName) lines.push('- OS: ' + p.osName + (p.osVersion ? ' (' + p.osVersion + ')' : ''));
    if (p.hardwareModel) lines.push('- Model: ' + p.hardwareModel);
    if (p.architecture) lines.push('- Architecture: ' + p.architecture);
    if (p.cpu) lines.push('- Processor: ' + p.cpu);
    if (p.totalRamGB !== null) {
      lines.push(
        '- Memory: ' +
          p.totalRamGB +
          ' GB total' +
          (p.availRamGB !== null ? ', ' + p.availRamGB + ' GB available' : '') +
          (p.swapUsedGB !== null ? ', ' + p.swapUsedGB + ' GB swap used' : '')
      );
    }
    if (p.disks.length > 0) {
      p.disks.forEach(function (d) {
        lines.push(
          '- Storage (' +
            d.mount +
            '): ' +
            (d.freeGB !== null ? d.freeGB + ' GB free' : '') +
            (d.totalGB !== null ? ' / ' + d.totalGB + ' GB total' : '') +
            (d.usedPct !== null ? ' (' + d.usedPct + '% used)' : '')
        );
      });
    }
    if (p.batteryHealthPct !== null || p.batteryCycles !== null) {
      lines.push(
        '- Battery: ' +
          (p.batteryHealthPct !== null ? p.batteryHealthPct + '% health' : 'unknown health') +
          (p.batteryCycles !== null ? ', ' + p.batteryCycles + ' cycles' : '') +
          (p.batteryCondition ? ', ' + p.batteryCondition : '')
      );
    }
    if (p.uptimeDays !== null) lines.push('- Uptime: ' + p.uptimeDays + ' days');

    lines.push('');
    lines.push('## Findings and Solutions');
    result.findings.forEach(function (f, idx) {
      lines.push('');
      lines.push('### ' + (idx + 1) + '. [' + f.severity.toUpperCase() + '] ' + f.title);
      if (f.metric) lines.push('Detected: ' + f.metric);
      lines.push(f.summary);
      if (f.steps.length > 0) {
        lines.push('Steps:');
        f.steps.forEach(function (s, i) {
          lines.push((i + 1) + '. ' + s);
        });
      }
      if (f.commands.length > 0) {
        lines.push('Commands:');
        f.commands.forEach(function (c) {
          lines.push('- ' + c.label + ' (' + c.shell + '): `' + c.command + '`');
        });
      }
    });

    if (result.passed.length > 0) {
      lines.push('');
      lines.push('## Checks Passed');
      result.passed.forEach(function (item) {
        lines.push('- ' + item);
      });
    }

    return lines.join('\n');
  }

  global.SystemInfoAnalyzer = {
    parseSystemInfo: parseSystemInfo,
    diagnose: diagnose,
    formatReportMarkdown: formatReportMarkdown
  };
})(window);
