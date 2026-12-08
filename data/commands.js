/*
 * System Commands Reference Database (Windows & macOS)
 * All commands are plain text, read-only unless explicitly flagged.
 * Exposed on window.SystemInfoData so the app works over both file:// and HTTP.
 */
(function (global) {
  'use strict';

  var COLLECTORS = [
    {
      id: 'win-ps',
      os: 'windows',
      label: 'Windows (PowerShell)',
      shell: 'PowerShell',
      note: 'Run in PowerShell, then copy the output and paste it below.',
      command:
        '$os = Get-CimInstance Win32_OperatingSystem; $cpu = Get-CimInstance Win32_Processor; $disk = Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3"; $uptime = (Get-Date) - $os.LastBootUpTime; "OS Name: $($os.Caption)"; "OS Version: $($os.Version) Build $($os.BuildNumber)"; "Architecture: $($os.OSArchitecture)"; "Processor: $($cpu.Name)"; "Total Physical Memory: $([math]::Round($os.TotalVisibleMemorySize/1MB,2)) GB"; "Available Physical Memory: $([math]::Round($os.FreePhysicalMemory/1MB,2)) GB"; "Uptime: $([math]::Floor($uptime.TotalDays)) days"; $disk | ForEach-Object { "Drive $($_.DeviceID) Free: $([math]::Round($_.FreeSpace/1GB,1)) GB / Total: $([math]::Round($_.Size/1GB,1)) GB" }'
    },
    {
      id: 'win-cmd',
      os: 'windows',
      label: 'Windows (CMD)',
      shell: 'Command Prompt',
      note: 'Built-in Windows command. Paste the full output into the analyzer.',
      command: 'systeminfo'
    },
    {
      id: 'mac-term',
      os: 'macos',
      label: 'macOS (Terminal)',
      shell: 'Terminal',
      note: 'Run in Terminal, then copy the output and paste it below.',
      command:
        'sw_vers; system_profiler SPHardwareDataType SPPowerDataType | grep -E "Model Name|Chip|Processor Name|Total Number of Cores|Memory:|Cycle Count|Condition|Maximum Capacity"; uptime; df -h / /System/Volumes/Data 2>/dev/null | awk \'NR==1 || !seen[$1]++\'; sysctl vm.swapusage'
    }
  ];

  var SCENARIOS = [
    { id: 'all', label: 'All Scenarios' },
    { id: 'system-info', label: 'System Info' },
    { id: 'memory-cpu', label: 'Memory & CPU' },
    { id: 'storage', label: 'Storage & Disk' },
    { id: 'battery', label: 'Battery & Power' },
    { id: 'network', label: 'Network' },
    { id: 'repair', label: 'System Repair' },
    { id: 'logs', label: 'Logs & Crashes' },
    { id: 'security', label: 'Updates & Security' }
  ];

  var COMMANDS = [
    /* ===================== SYSTEM INFO ===================== */
    {
      id: 'win-systeminfo',
      scenario: 'system-info',
      os: 'windows',
      shell: 'CMD / PowerShell',
      title: 'Full OS, hardware, hotfix, and memory summary',
      description: 'Displays Windows edition, build number, boot time, BIOS version, RAM totals, installed hotfixes, and network cards.',
      command: 'systeminfo',
      privilege: 'Standard user',
      readonly: true,
      tags: ['specs', 'os', 'version', 'ram', 'uptime', 'bios', 'hotfix']
    },
    {
      id: 'win-computerinfo',
      scenario: 'system-info',
      os: 'windows',
      shell: 'PowerShell',
      title: 'Detailed Windows computer profile',
      description: 'Lists OS version, Windows build, hardware manufacturer, BIOS, processors, and memory properties in structured fields.',
      command: 'Get-ComputerInfo | Select-Object CsName, WindowsProductName, WindowsDisplayVersion, OsBuildNumber, CsManufacturer, CsModel, CsNumberOfLogicalProcessors, CsTotalPhysicalMemory',
      privilege: 'Standard user',
      readonly: true,
      tags: ['specs', 'hardware', 'build', 'model', 'powershell']
    },
    {
      id: 'win-gpu-dxdiag',
      scenario: 'system-info',
      os: 'windows',
      shell: 'PowerShell',
      title: 'GPU model, driver version, and VRAM',
      description: 'Checks installed graphics adapters, driver versions, and adapter RAM.',
      command: 'Get-CimInstance Win32_VideoController | Select-Object Name, DriverVersion, DriverDate, Status',
      privilege: 'Standard user',
      readonly: true,
      tags: ['gpu', 'graphics', 'video', 'driver', 'display']
    },
    {
      id: 'win-serial',
      scenario: 'system-info',
      os: 'windows',
      shell: 'PowerShell',
      title: 'Device serial number and motherboard info',
      description: 'Useful for warranty lookups, BIOS updates, and exact model identification.',
      command: 'Get-CimInstance Win32_BIOS | Select-Object Manufacturer, SMBIOSBIOSVersion, SerialNumber',
      privilege: 'Standard user',
      readonly: true,
      tags: ['serial', 'bios', 'warranty', 'motherboard']
    },
    {
      id: 'mac-sw-vers',
      scenario: 'system-info',
      os: 'macos',
      shell: 'Terminal',
      title: 'macOS version and build number',
      description: 'Shows the exact macOS product name, version number, and build ID.',
      command: 'sw_vers',
      privilege: 'Standard user',
      readonly: true,
      tags: ['os', 'version', 'build', 'macos']
    },
    {
      id: 'mac-hardware',
      scenario: 'system-info',
      os: 'macos',
      shell: 'Terminal',
      title: 'Hardware overview (chip, cores, RAM, serial)',
      description: 'Prints Mac model identifier, Apple Silicon chip or Intel CPU, core counts, installed memory, and serial number.',
      command: 'system_profiler SPHardwareDataType',
      privilege: 'Standard user',
      readonly: true,
      tags: ['specs', 'chip', 'cpu', 'ram', 'model', 'serial']
    },
    {
      id: 'mac-gpu',
      scenario: 'system-info',
      os: 'macos',
      shell: 'Terminal',
      title: 'Graphics and connected displays',
      description: 'Lists GPU cores, Metal support, display resolution, and refresh rate.',
      command: 'system_profiler SPDisplaysDataType',
      privilege: 'Standard user',
      readonly: true,
      tags: ['gpu', 'display', 'monitor', 'metal', 'graphics']
    },

    /* ===================== MEMORY & CPU ===================== */
    {
      id: 'win-top-ram',
      scenario: 'memory-cpu',
      os: 'windows',
      shell: 'PowerShell',
      title: 'Top 15 processes by memory usage',
      description: 'Finds applications consuming the most RAM when the system feels sluggish.',
      command: 'Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 15 Name, Id, @{N="RAM_MB";E={[math]::Round($_.WorkingSet64/1MB,1)}}, CPU',
      privilege: 'Standard user',
      readonly: true,
      tags: ['ram', 'memory', 'processes', 'slow', 'leak']
    },
    {
      id: 'win-top-cpu',
      scenario: 'memory-cpu',
      os: 'windows',
      shell: 'PowerShell',
      title: 'Check live CPU load and top CPU processes',
      description: 'Reads current processor load percentage and the heaviest CPU consumers.',
      command: 'Get-CimInstance Win32_Processor | Select-Object Name, LoadPercentage, CurrentClockSpeed, MaxClockSpeed; Get-Process | Sort-Object CPU -Descending | Select-Object -First 10 Name, Id, CPU',
      privilege: 'Standard user',
      readonly: true,
      tags: ['cpu', 'load', 'fan', 'overheating', 'slow']
    },
    {
      id: 'win-startup',
      scenario: 'memory-cpu',
      os: 'windows',
      shell: 'PowerShell',
      title: 'List startup applications',
      description: 'Shows programs configured to launch automatically when Windows starts.',
      command: 'Get-CimInstance Win32_StartupCommand | Select-Object Name, Command, Location',
      privilege: 'Standard user',
      readonly: true,
      tags: ['startup', 'boot', 'slow', 'autostart']
    },
    {
      id: 'win-uptime',
      scenario: 'memory-cpu',
      os: 'windows',
      shell: 'PowerShell',
      title: 'Exact last boot time and system uptime',
      description: 'Note: Windows Fast Startup does not reset kernel uptime on normal Shut Down; use Restart instead.',
      command: '$boot = (Get-CimInstance Win32_OperatingSystem).LastBootUpTime; "Last Boot: $boot"; "Uptime: $((Get-Date) - $boot)"',
      privilege: 'Standard user',
      readonly: true,
      tags: ['uptime', 'boot', 'restart', 'fast startup']
    },
    {
      id: 'mac-memory-pressure',
      scenario: 'memory-cpu',
      os: 'macos',
      shell: 'Terminal',
      title: 'Check macOS memory pressure and swap usage',
      description: 'Shows free memory percentage and how much disk swap macOS is currently using.',
      command: 'memory_pressure | grep -E "System-wide|Pages"; sysctl vm.swapusage',
      privilege: 'Standard user',
      readonly: true,
      tags: ['ram', 'memory', 'swap', 'pressure', 'slow']
    },
    {
      id: 'mac-top-mem',
      scenario: 'memory-cpu',
      os: 'macos',
      shell: 'Terminal',
      title: 'Snapshot of top 15 processes by RAM',
      description: 'Captures a one-time sorted snapshot of memory-heavy processes without staying interactive.',
      command: 'top -l 1 -o mem -n 15 -stats pid,command,cpu,mem,state',
      privilege: 'Standard user',
      readonly: true,
      tags: ['ram', 'memory', 'processes', 'top']
    },
    {
      id: 'mac-top-cpu',
      scenario: 'memory-cpu',
      os: 'macos',
      shell: 'Terminal',
      title: 'Snapshot of top 15 processes by CPU',
      description: 'Identifies runaway background agents causing high fan noise or heat.',
      command: 'top -l 1 -o cpu -n 15 -stats pid,command,cpu,mem,time',
      privilege: 'Standard user',
      readonly: true,
      tags: ['cpu', 'fan', 'heat', 'overheating', 'processes']
    },
    {
      id: 'mac-launch-agents',
      scenario: 'memory-cpu',
      os: 'macos',
      shell: 'Terminal',
      title: 'List user and system login background items',
      description: 'Lists LaunchAgents and LaunchDaemons that run automatically in the background.',
      command: 'ls -la ~/Library/LaunchAgents /Library/LaunchAgents /Library/LaunchDaemons',
      privilege: 'Standard user',
      readonly: true,
      tags: ['startup', 'boot', 'background', 'launchd']
    },

    /* ===================== STORAGE & DISK ===================== */
    {
      id: 'win-disk-space',
      scenario: 'storage',
      os: 'windows',
      shell: 'PowerShell',
      title: 'Check free space on all drives',
      description: 'Displays used, free, and total capacity in GB for every local volume.',
      command: 'Get-Volume | Where-Object DriveLetter | Select-Object DriveLetter, FileSystemLabel, HealthStatus, @{N="Free_GB";E={[math]::Round($_.SizeRemaining/1GB,2)}}, @{N="Total_GB";E={[math]::Round($_.Size/1GB,2)}}',
      privilege: 'Standard user',
      readonly: true,
      tags: ['disk', 'storage', 'space', 'drive', 'full']
    },
    {
      id: 'win-disk-health',
      scenario: 'storage',
      os: 'windows',
      shell: 'PowerShell',
      title: 'Physical drive health, media type (SSD/HDD), and wear',
      description: 'Checks whether drives are SSD or HDD and inspects Windows reliability health status.',
      command: 'Get-PhysicalDisk | Select-Object FriendlyName, MediaType, BusType, HealthStatus, OperationalStatus, @{N="Size_GB";E={[math]::Round($_.Size/1GB,1)}}',
      privilege: 'Standard user',
      readonly: true,
      tags: ['ssd', 'hdd', 'smart', 'health', 'disk', 'failure']
    },
    {
      id: 'win-disk-smart',
      scenario: 'storage',
      os: 'windows',
      shell: 'PowerShell (Admin)',
      title: 'Detailed drive wear, temperature, and read/write errors',
      description: 'Reads SMART reliability counters such as drive temperature, wear level, and uncorrected errors.',
      command: 'Get-PhysicalDisk | Get-StorageReliabilityCounter | Select-Object DeviceId, Temperature, Wear, ReadErrorsTotal, WriteErrorsTotal, PowerOnHours',
      privilege: 'Administrator',
      readonly: true,
      tags: ['smart', 'temperature', 'wear', 'errors', 'ssd']
    },
    {
      id: 'mac-disk-space',
      scenario: 'storage',
      os: 'macos',
      shell: 'Terminal',
      title: 'Check disk usage and available space',
      description: 'Shows mounted APFS volumes, used percentage, and available gigabytes.',
      command: 'df -h / /System/Volumes/Data',
      privilege: 'Standard user',
      readonly: true,
      tags: ['disk', 'storage', 'space', 'full', 'apfs']
    },
    {
      id: 'mac-disk-smart',
      scenario: 'storage',
      os: 'macos',
      shell: 'Terminal',
      title: 'Check internal drive SMART status and APFS containers',
      description: 'Verifies whether the internal SSD reports SMART Verified or Failing.',
      command: 'diskutil info disk0 | grep -E "Device / Media Name|Solid State|Disk Size|SMART Status"',
      privilege: 'Standard user',
      readonly: true,
      tags: ['smart', 'ssd', 'health', 'diskutil']
    },
    {
      id: 'mac-large-folders',
      scenario: 'storage',
      os: 'macos',
      shell: 'Terminal',
      title: 'Find largest folders in home directory',
      description: 'Shows which top-level folders in your user directory take up the most storage.',
      command: 'du -sh ~/* ~/Library/* 2>/dev/null | sort -hr | head -n 20',
      privilege: 'Standard user',
      readonly: true,
      tags: ['storage', 'large files', 'cleanup', 'space']
    },
    {
      id: 'mac-snapshots',
      scenario: 'storage',
      os: 'macos',
      shell: 'Terminal',
      title: 'List local Time Machine snapshots consuming System Data',
      description: 'Hidden local snapshots often account for large System Data storage usage.',
      command: 'tmutil listlocalsnapshots /',
      privilege: 'Standard user',
      readonly: true,
      tags: ['system data', 'snapshots', 'time machine', 'storage']
    },

    /* ===================== BATTERY & POWER ===================== */
    {
      id: 'win-battery-report',
      scenario: 'battery',
      os: 'windows',
      shell: 'CMD / PowerShell',
      title: 'Generate full Windows battery health report',
      description: 'Creates an HTML report comparing design capacity vs current full charge capacity, cycle count, and battery drain history.',
      command: 'powercfg /batteryreport /output "$env:USERPROFILE\\Desktop\\battery-report.html"',
      privilege: 'Standard user',
      readonly: false,
      tags: ['battery', 'health', 'cycles', 'drain', 'laptop']
    },
    {
      id: 'win-battery-quick',
      scenario: 'battery',
      os: 'windows',
      shell: 'PowerShell',
      title: 'Quick battery status and charge level',
      description: 'Prints current battery charge percentage, status, and estimated runtime.',
      command: 'Get-CimInstance Win32_Battery | Select-Object Name, EstimatedChargeRemaining, BatteryStatus, EstimatedRunTime',
      privilege: 'Standard user',
      readonly: true,
      tags: ['battery', 'charge', 'power']
    },
    {
      id: 'win-sleep-study',
      scenario: 'battery',
      os: 'windows',
      shell: 'CMD / PowerShell (Admin)',
      title: 'Diagnose Modern Standby battery drain during sleep',
      description: 'Generates a sleep study report showing what woke the laptop or drained battery while the lid was closed.',
      command: 'powercfg /sleepstudy /output "$env:USERPROFILE\\Desktop\\sleep-study.html"',
      privilege: 'Administrator',
      readonly: false,
      tags: ['sleep', 'standby', 'drain', 'battery', 'wake']
    },
    {
      id: 'mac-battery-health',
      scenario: 'battery',
      os: 'macos',
      shell: 'Terminal',
      title: 'Check MacBook battery cycle count and condition',
      description: 'Displays cycle count, battery condition, maximum capacity percentage, and charging state.',
      command: 'system_profiler SPPowerDataType | grep -E "Cycle Count|Condition|Maximum Capacity|State of Charge|Wattage"',
      privilege: 'Standard user',
      readonly: true,
      tags: ['battery', 'cycles', 'health', 'condition', 'charger']
    },
    {
      id: 'mac-sleep-assertions',
      scenario: 'battery',
      os: 'macos',
      shell: 'Terminal',
      title: 'Find apps preventing sleep or draining battery',
      description: 'Lists active power assertions that block display sleep or system idle sleep.',
      command: 'pmset -g assertions',
      privilege: 'Standard user',
      readonly: true,
      tags: ['sleep', 'battery', 'drain', 'wake', 'pmset']
    },
    {
      id: 'mac-thermal',
      scenario: 'battery',
      os: 'macos',
      shell: 'Terminal',
      title: 'Check thermal throttling state',
      description: 'Shows whether macOS is throttling CPU speed due to high heat.',
      command: 'pmset -g therm',
      privilege: 'Standard user',
      readonly: true,
      tags: ['thermal', 'heat', 'overheating', 'throttling', 'fan']
    },

    /* ===================== NETWORK ===================== */
    {
      id: 'win-ipconfig',
      scenario: 'network',
      os: 'windows',
      shell: 'CMD / PowerShell',
      title: 'Inspect all network adapters, IPs, DHCP, and DNS',
      description: 'Checks if you have a valid IP address (not 169.254.x.x), gateway, and DNS servers.',
      command: 'ipconfig /all',
      privilege: 'Standard user',
      readonly: true,
      tags: ['ip', 'dns', 'dhcp', 'wifi', 'ethernet', 'network']
    },
    {
      id: 'win-wifi-signal',
      scenario: 'network',
      os: 'windows',
      shell: 'CMD / PowerShell',
      title: 'Check Wi-Fi signal strength, channel, and link speed',
      description: 'Shows connected SSID, radio type (Wi-Fi 5/6/6E), band, receive/transmit rates, and signal quality.',
      command: 'netsh wlan show interfaces',
      privilege: 'Standard user',
      readonly: true,
      tags: ['wifi', 'signal', 'speed', 'wireless', 'drops']
    },
    {
      id: 'win-flush-dns',
      scenario: 'network',
      os: 'windows',
      shell: 'CMD / PowerShell (Admin)',
      title: 'Flush DNS cache and renew IP address',
      description: 'Resolves stale DNS lookups and broken DHCP leases without rebooting.',
      command: 'ipconfig /flushdns && ipconfig /release && ipconfig /renew',
      privilege: 'Administrator',
      readonly: false,
      tags: ['dns', 'flush', 'wifi', 'internet', 'fix']
    },
    {
      id: 'win-reset-netstack',
      scenario: 'network',
      os: 'windows',
      shell: 'CMD / PowerShell (Admin)',
      title: 'Reset Windows Winsock and TCP/IP stack',
      description: 'Fixes persistent no-internet or corrupted socket errors. Requires a restart afterward.',
      command: 'netsh winsock reset && netsh int ip reset',
      privilege: 'Administrator',
      readonly: false,
      tags: ['network', 'reset', 'winsock', 'tcp', 'repair']
    },
    {
      id: 'mac-network-info',
      scenario: 'network',
      os: 'macos',
      shell: 'Terminal',
      title: 'Check active network interfaces, IP, and DNS servers',
      description: 'Lists hardware ports, active IP address, and configured DNS resolvers.',
      command: 'networksetup -listallhardwareports; scutil --dns | grep -E "nameserver|domain" | head -n 20',
      privilege: 'Standard user',
      readonly: true,
      tags: ['ip', 'dns', 'wifi', 'ethernet', 'network']
    },
    {
      id: 'mac-wifi-info',
      scenario: 'network',
      os: 'macos',
      shell: 'Terminal',
      title: 'Check macOS Wi-Fi connection details and signal',
      description: 'Shows current Wi-Fi PHY mode, channel, signal/noise (RSSI), and transmit rate.',
      command: 'system_profiler SPAirPortDataType | grep -A 20 "Current Network Information"',
      privilege: 'Standard user',
      readonly: true,
      tags: ['wifi', 'signal', 'rssi', 'drops', 'wireless']
    },
    {
      id: 'mac-flush-dns',
      scenario: 'network',
      os: 'macos',
      shell: 'Terminal',
      title: 'Flush macOS DNS cache',
      description: 'Clears cached DNS entries and restarts mDNSResponder.',
      command: 'sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder',
      privilege: 'Administrator (sudo)',
      readonly: false,
      tags: ['dns', 'flush', 'internet', 'fix']
    },
    {
      id: 'mac-open-ports',
      scenario: 'network',
      os: 'macos',
      shell: 'Terminal',
      title: 'List listening local ports and owning processes',
      description: 'Useful for spotting port conflicts or unexpected background servers.',
      command: 'lsof -iTCP -sTCP:LISTEN -n -P',
      privilege: 'Standard user',
      readonly: true,
      tags: ['ports', 'tcp', 'server', 'localhost', 'network']
    },

    /* ===================== SYSTEM REPAIR ===================== */
    {
      id: 'win-dism-sfc',
      scenario: 'repair',
      os: 'windows',
      shell: 'CMD / PowerShell (Admin)',
      title: 'Repair corrupted Windows system image and system files',
      description: 'Run DISM first to repair the component store, then SFC to verify and restore protected Windows files.',
      command: 'DISM /Online /Cleanup-Image /RestoreHealth && sfc /scannow',
      privilege: 'Administrator',
      readonly: false,
      tags: ['repair', 'corrupt', 'sfc', 'dism', 'crash', 'bsod']
    },
    {
      id: 'win-chkdsk',
      scenario: 'repair',
      os: 'windows',
      shell: 'CMD / PowerShell (Admin)',
      title: 'Scan C: drive for file system errors (read-only first)',
      description: 'Checks NTFS integrity without locking the volume. If errors appear, run chkdsk C: /f and restart.',
      command: 'chkdsk C: /scan',
      privilege: 'Administrator',
      readonly: true,
      tags: ['disk', 'ntfs', 'chkdsk', 'repair', 'errors']
    },
    {
      id: 'win-full-restart',
      scenario: 'repair',
      os: 'windows',
      shell: 'CMD / PowerShell',
      title: 'Force a full clean kernel restart (bypasses Fast Startup)',
      description: 'Clears stale kernel state and applies pending updates cleanly.',
      command: 'shutdown /r /t 0',
      privilege: 'Standard user',
      readonly: false,
      tags: ['restart', 'reboot', 'uptime', 'fast startup']
    },
    {
      id: 'mac-verify-volume',
      scenario: 'repair',
      os: 'macos',
      shell: 'Terminal',
      title: 'Verify boot APFS volume integrity',
      description: 'Read-only check equivalent to Disk Utility First Aid verification.',
      command: 'diskutil verifyVolume /',
      privilege: 'Standard user',
      readonly: true,
      tags: ['disk', 'apfs', 'first aid', 'repair', 'verify']
    },
    {
      id: 'mac-rebuild-spotlight',
      scenario: 'repair',
      os: 'macos',
      shell: 'Terminal',
      title: 'Rebuild Spotlight index (fixes stuck mds_stores CPU spikes)',
      description: 'Resets the Spotlight search index when mds_stores consumes high CPU or search misses files.',
      command: 'sudo mdutil -E /',
      privilege: 'Administrator (sudo)',
      readonly: false,
      tags: ['spotlight', 'mds_stores', 'cpu', 'search', 'index']
    },

    /* ===================== LOGS & CRASHES ===================== */
    {
      id: 'win-recent-errors',
      scenario: 'logs',
      os: 'windows',
      shell: 'PowerShell',
      title: 'View last 20 critical and error events from System log',
      description: 'Surfaces driver failures, unexpected shutdowns (Event ID 41), disk errors, and crash clues.',
      command: 'Get-WinEvent -FilterHashtable @{LogName="System"; Level=1,2} -MaxEvents 20 | Select-Object TimeCreated, Id, ProviderName, Message | Format-List',
      privilege: 'Standard user',
      readonly: true,
      tags: ['logs', 'events', 'crash', 'bsod', 'kernel-power']
    },
    {
      id: 'win-minidumps',
      scenario: 'logs',
      os: 'windows',
      shell: 'PowerShell',
      title: 'Check for recent BSOD crash minidump files',
      description: 'Lists recent kernel crash dumps created after a Blue Screen of Death.',
      command: 'Get-ChildItem C:\\Windows\\Minidump -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object Name, LastWriteTime, Length',
      privilege: 'Standard user',
      readonly: true,
      tags: ['bsod', 'minidump', 'crash', 'dump']
    },
    {
      id: 'mac-panic-logs',
      scenario: 'logs',
      os: 'macos',
      shell: 'Terminal',
      title: 'List recent kernel panic and crash logs',
      description: 'Checks system DiagnosticReports for kernel panic logs or repeated app crashes.',
      command: 'ls -lt /Library/Logs/DiagnosticReports ~/Library/Logs/DiagnosticReports 2>/dev/null | head -n 25',
      privilege: 'Standard user',
      readonly: true,
      tags: ['panic', 'crash', 'logs', 'freeze']
    },
    {
      id: 'mac-shutdown-cause',
      scenario: 'logs',
      os: 'macos',
      shell: 'Terminal',
      title: 'Check previous shutdown cause codes (last 24 hours)',
      description: 'Code 5 = normal shutdown; negative codes (e.g., -128, -60, -20) point to power, storage, or hardware faults.',
      command: 'log show --predicate \'eventMessage contains "Previous shutdown cause"\' --last 24h',
      privilege: 'Standard user',
      readonly: true,
      tags: ['shutdown', 'crash', 'power', 'logs']
    },

    /* ===================== UPDATES & SECURITY ===================== */
    {
      id: 'win-hotfixes',
      scenario: 'security',
      os: 'windows',
      shell: 'PowerShell',
      title: 'List recently installed Windows updates',
      description: 'Shows the latest KB security updates and installation dates.',
      command: 'Get-HotFix | Sort-Object InstalledOn -Descending | Select-Object -First 15 HotFixID, Description, InstalledOn',
      privilege: 'Standard user',
      readonly: true,
      tags: ['updates', 'kb', 'hotfix', 'security', 'patch']
    },
    {
      id: 'win-defender-status',
      scenario: 'security',
      os: 'windows',
      shell: 'PowerShell',
      title: 'Check Windows Defender protection status',
      description: 'Verifies real-time protection, signature age, and last quick scan time.',
      command: 'Get-MpComputerStatus | Select-Object RealTimeProtectionEnabled, AntivirusSignatureAge, QuickScanEndTime, FullScanEndTime',
      privilege: 'Standard user',
      readonly: true,
      tags: ['security', 'defender', 'antivirus', 'malware']
    },
    {
      id: 'mac-software-update',
      scenario: 'security',
      os: 'macos',
      shell: 'Terminal',
      title: 'Check for available macOS system updates',
      description: 'Queries Apple servers for pending macOS security patches and OS upgrades.',
      command: 'softwareupdate -l',
      privilege: 'Standard user',
      readonly: true,
      tags: ['updates', 'macos', 'patch', 'security']
    },
    {
      id: 'mac-security-status',
      scenario: 'security',
      os: 'macos',
      shell: 'Terminal',
      title: 'Check FileVault encryption, SIP, and Gatekeeper status',
      description: 'Verifies core macOS security protections are enabled.',
      command: 'fdesetup status; csrutil status; spctl --status',
      privilege: 'Standard user',
      readonly: true,
      tags: ['filevault', 'sip', 'gatekeeper', 'security', 'encryption']
    }
  ];

  var SYMPTOMS = [
    { id: 'slow-general', label: 'Slow / laggy performance' },
    { id: 'slow-boot', label: 'Slow startup' },
    { id: 'overheating', label: 'High fan noise / overheating' },
    { id: 'battery-drain', label: 'Battery draining fast' },
    { id: 'low-storage', label: 'Running out of storage' },
    { id: 'wifi-drops', label: 'Wi-Fi / network issues' },
    { id: 'crashes', label: 'Freezing / crashes / BSOD' }
  ];

  var SAMPLES = {
    windows:
      'OS Name:                   Microsoft Windows 10 Home\n' +
      'OS Version:                10.0.19045 N/A Build 19045\n' +
      'System Type:               x64-based PC\n' +
      'Processor(s):              1 Processor(s) Installed.\n' +
      '                           [01]: Intel64 Family 6 Model 142 Stepping 12 GenuineIntel ~1800 Mhz\n' +
      'System Boot Time:          11/10/2026, 8:14:22 AM\n' +
      'Total Physical Memory:     8,064 MB\n' +
      'Available Physical Memory: 892 MB\n' +
      'Virtual Memory: Max Size:  16,256 MB\n' +
      'Virtual Memory: In Use:    13,940 MB\n' +
      'Drive C: Free: 9.4 GB / Total: 237.5 GB\n' +
      'MediaType: HDD\n' +
      'DESIGN CAPACITY: 45,000 mWh\n' +
      'FULL CHARGE CAPACITY: 31,500 mWh\n' +
      'CYCLE COUNT: 612\n' +
      'IPv4 Address: 169.254.44.19\n',
    macos:
      'ProductName:            macOS\n' +
      'ProductVersion:         13.6.7\n' +
      'BuildVersion:           22G720\n' +
      'Model Name: MacBook Air\n' +
      'Chip: Apple M1\n' +
      'Total Number of Cores: 8 (4 performance and 4 efficiency)\n' +
      'Memory: 8 GB\n' +
      'Cycle Count: 890\n' +
      'Condition: Service Recommended\n' +
      'Maximum Capacity: 74%\n' +
      '19:14  up 28 days,  4:12, 2 users, load averages: 4.82 4.15 3.90\n' +
      'Filesystem       Size   Used  Avail Capacity iused      ifree %iused  Mounted on\n' +
      '/dev/disk3s5    228Gi  215Gi   11Gi    95%  348120 118423920    0%   /System/Volumes/Data\n' +
      'vm.swapusage: total = 8192.00M  used = 7120.50M  free = 1071.50M  (encrypted)\n' +
      'System-wide memory free percentage: 11%\n'
  };

  global.SystemInfoData = {
    COLLECTORS: COLLECTORS,
    SCENARIOS: SCENARIOS,
    COMMANDS: COMMANDS,
    SYMPTOMS: SYMPTOMS,
    SAMPLES: SAMPLES
  };
})(window);
