#!/usr/bin/env node
/** Audit volume-verified.json for non-clinic / non-email / dedupe problems. */
import fs from 'fs';
const rows = JSON.parse(fs.readFileSync('scripts/outreach/volume-verified.json','utf8'));
const byDomain = new Map();
for (const r of rows) byDomain.set(r.email.split('@')[1], (byDomain.get(r.email.split('@')[1])||0)+1);
console.log('total', rows.length, 'unique emails', new Set(rows.map(r=>r.email)).size, 'unique domains', byDomain.size);
console.log('duplicate domains', [...byDomain].filter(([,n])=>n>1));
console.log('suspicious names', rows.filter(r=>/spagrades|threebestrated|medicalspaproviders|provenexpert|trustpilot|facebook|instagram|issuu|directory|reviews|best of|top \d/i.test(r.clinic_name+' '+r.evidence_url)).map(r=>[r.lead_id,r.clinic_name,r.email,r.evidence_url]));
console.log('no city', rows.filter(r=>!r.city).length, 'no phone', rows.filter(r=>!r.phone).length);
console.log('sample', rows.slice(0,5).map(r=>({id:r.lead_id,name:r.clinic_name,email:r.email,city:r.city,evidence:r.evidence})));
