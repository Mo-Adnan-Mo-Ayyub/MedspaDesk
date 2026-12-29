@echo off 
cd /d C:\Users\HP\medspadesk 
node scripts\outreach\brevo-send.mjs --template day1 --limit 7 --from 2026-12-28T14:00:00Z --interval 12 > data\outreach-day1-run.log 2>&1
