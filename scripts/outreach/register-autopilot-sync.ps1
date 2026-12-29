$ErrorActionPreference = 'Stop'
$action = New-ScheduledTaskAction -Execute 'node.exe' -Argument 'C:\Users\HP\medspadesk\scripts\outreach\cloud-sync.mjs' -WorkingDirectory 'C:\Users\HP\medspadesk'
$trigger = New-ScheduledTaskTrigger -AtLogOn
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Days 365)
Register-ScheduledTask -TaskName 'MedspaDesk-CloudSync' -Action $action -Trigger $trigger -Settings $settings -Description 'Sync local MedspaDesk outreach sends to GitHub cloud autopilot state' -Force | Out-Null
Start-ScheduledTask -TaskName 'MedspaDesk-CloudSync'
Get-ScheduledTask -TaskName 'MedspaDesk-CloudSync' | Select-Object TaskName,State | Format-List
