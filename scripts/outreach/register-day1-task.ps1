$ErrorActionPreference = 'Stop'
$action = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument '/c "C:\Users\HP\medspadesk\scripts\outreach\run-day1.cmd"' -WorkingDirectory 'C:\Users\HP\medspadesk'
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date '2026-12-28T19:30:00+05:30')
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName 'MedspaDesk-Day1-Outreach' -Action $action -Trigger $trigger -Settings $settings -Description 'Send MedspaDesk Miami Day 1 outreach batch (7 emails, staggered) via Brevo' -Force | Out-Null
Get-ScheduledTask -TaskName 'MedspaDesk-Day1-Outreach' | Select-Object TaskName,State | Format-List
Get-ScheduledTaskInfo -TaskName 'MedspaDesk-Day1-Outreach' | Select-Object TaskName,NextRunTime,LastRunTime,LastTaskResult | Format-List
