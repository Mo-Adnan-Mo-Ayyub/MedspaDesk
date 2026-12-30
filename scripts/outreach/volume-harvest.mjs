#!/usr/bin/env node
/**
 * Bulk seed harvester for the volume test.
 * Fetches US city pages from usmedspadirectory.com, extracts outbound clinic
 * website links, and appends new unique hosts to volume-seeds.txt.
 * Seeds only — emails are still extracted/verified later by volume-verify.mjs
 * from each clinic's own site (published-email + MX + med-spa evidence rules).
 */
import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
const SEEDS = path.join(ROOT, 'scripts/outreach/volume-seeds.txt');

// [stateSlug, citySlug, City, ST]
const CITIES = [
['california','los-angeles','Los Angeles','CA'],['california','san-diego','San Diego','CA'],['california','san-jose','San Jose','CA'],
['california','san-francisco','San Francisco','CA'],['california','fresno','Fresno','CA'],['california','sacramento','Sacramento','CA'],
['california','long-beach','Long Beach','CA'],['california','oakland','Oakland','CA'],['california','bakersfield','Bakersfield','CA'],
['california','anaheim','Anaheim','CA'],['california','santa-ana','Santa Ana','CA'],['california','riverside','Riverside','CA'],
['california','stockton','Stockton','CA'],['california','chula-vista','Chula Vista','CA'],['california','irvine','Irvine','CA'],
['california','fremont','Fremont','CA'],['california','san-bernardino','San Bernardino','CA'],['california','modesto','Modesto','CA'],
['california','fontana','Fontana','CA'],['california','oxnard','Oxnard','CA'],['california','moreno-valley','Moreno Valley','CA'],
['california','huntington-beach','Huntington Beach','CA'],['california','glendale','Glendale','CA'],['california','santa-clarita','Santa Clarita','CA'],
['california','garden-grove','Garden Grove','CA'],['california','oceanside','Oceanside','CA'],['california','rancho-cucamonga','Rancho Cucamonga','CA'],
['california','santa-rosa','Santa Rosa','CA'],['california','elk-grove','Elk Grove','CA'],['california','ontario','Ontario','CA'],
['california','lancaster','Lancaster','CA'],['california','palmdale','Palmdale','CA'],['california','salinas','Salinas','CA'],
['california','hayward','Hayward','CA'],['california','pomona','Pomona','CA'],['california','escondido','Escondido','CA'],
['california','torrance','Torrance','CA'],['california','sunnyvale','Sunnyvale','CA'],['california','concord','Concord','CA'],
['california','visalia','Visalia','CA'],['california','santa-clara','Santa Clara','CA'],['california','vallejo','Vallejo','CA'],
['california','simi-valley','Simi Valley','CA'],['california','thousand-oaks','Thousand Oaks','CA'],['california','fairfield','Fairfield','CA'],
['california','clovis','Clovis','CA'],['california','richmond','Richmond','CA'],['california','norwalk','Norwalk','CA'],
['california','antioch','Antioch','CA'],['california','daly-city','Daly City','CA'],['california','burbank','Burbank','CA'],
['california','san-mateo','San Mateo','CA'],['california','redding','Redding','CA'],['california','chico','Chico','CA'],
['texas','houston','Houston','TX'],['texas','san-antonio','San Antonio','TX'],['texas','dallas','Dallas','TX'],['texas','austin','Austin','TX'],
['texas','fort-worth','Fort Worth','TX'],['texas','el-paso','El Paso','TX'],['texas','arlington','Arlington','TX'],
['texas','corpus-christi','Corpus Christi','TX'],['texas','plano','Plano','TX'],['texas','lubbock','Lubbock','TX'],
['texas','laredo','Laredo','TX'],['texas','irving','Irving','TX'],['texas','garland','Garland','TX'],['texas','amarillo','Amarillo','TX'],
['texas','brownsville','Brownsville','TX'],['texas','mckinney','McKinney','TX'],['texas','frisco','Frisco','TX'],
['texas','pasadena','Pasadena','TX'],['texas','mesquite','Mesquite','TX'],['texas','mcallen','McAllen','TX'],
['texas','denton','Denton','TX'],['texas','midland','Midland','TX'],['texas','abilene','Abilene','TX'],['texas','beaumont','Beaumont','TX'],
['texas','round-rock','Round Rock','TX'],['texas','pearland','Pearland','TX'],['texas','sugar-land','Sugar Land','TX'],
['texas','college-station','College Station','TX'],['texas','tyler','Tyler','TX'],['texas','wichita-falls','Wichita Falls','TX'],
['texas','san-marcos','San Marcos','TX'],['texas','new-braunfels','New Braunfels','TX'],['texas','killeen','Killeen','TX'],
['texas','conroe','Conroe','TX'],['texas','victoria','Victoria','TX'],['texas','texarkana','Texarkana','TX'],
['florida','jacksonville','Jacksonville','FL'],['florida','miami','Miami','FL'],['florida','tampa','Tampa','FL'],['florida','orlando','Orlando','FL'],
['florida','st-petersburg','St. Petersburg','FL'],['florida','hialeah','Hialeah','FL'],['florida','tallahassee','Tallahassee','FL'],
['florida','fort-lauderdale','Fort Lauderdale','FL'],['florida','port-st-lucie','Port St. Lucie','FL'],['florida','cape-coral','Cape Coral','FL'],
['florida','pembroke-pines','Pembroke Pines','FL'],['florida','hollywood','Hollywood','FL'],['florida','gainesville','Gainesville','FL'],
['florida','miramar','Miramar','FL'],['florida','coral-springs','Coral Springs','FL'],['florida','clearwater','Clearwater','FL'],
['florida','miami-gardens','Miami Gardens','FL'],['florida','palm-bay','Palm Bay','FL'],['florida','west-palm-beach','West Palm Beach','FL'],
['florida','lakeland','Lakeland','FL'],['florida','pompano-beach','Pompano Beach','FL'],['florida','sarasota','Sarasota','FL'],
['florida','fort-myers','Fort Myers','FL'],['florida','daytona-beach','Daytona Beach','FL'],['florida','melbourne','Melbourne','FL'],
['florida','kissimmee','Kissimmee','FL'],['florida','homestead','Homestead','FL'],['florida','deltona','Deltona','FL'],
['florida','pensacola','Pensacola','FL'],['florida','panama-city','Panama City','FL'],['florida','boynton-beach','Boynton Beach','FL'],
['florida','delray-beach','Delray Beach','FL'],['florida','boca-raton','Boca Raton','FL'],['florida','winter-park','Winter Park','FL'],
['new-york','new-york-city','New York City','NY'],['new-york','buffalo','Buffalo','NY'],['new-york','rochester','Rochester','NY'],
['new-york','syracuse','Syracuse','NY'],['new-york','albany','Albany','NY'],['new-york','yonkers','Yonkers','NY'],
['new-york','utica','Utica','NY'],['new-york','binghamton','Binghamton','NY'],['new-york','schenectady','Schenectady','NY'],
['new-york','troy','Troy','NY'],['new-york','ithaca','Ithaca','NY'],['new-york','poughkeepsie','Poughkeepsie','NY'],
['pennsylvania','philadelphia','Philadelphia','PA'],['pennsylvania','pittsburgh','Pittsburgh','PA'],['pennsylvania','allentown','Allentown','PA'],
['pennsylvania','erie','Erie','PA'],['pennsylvania','reading','Reading','PA'],['pennsylvania','scranton','Scranton','PA'],
['pennsylvania','bethlehem','Bethlehem','PA'],['pennsylvania','lancaster','Lancaster','PA'],['pennsylvania','harrisburg','Harrisburg','PA'],
['pennsylvania','altoona','Altoona','PA'],['pennsylvania','york','York','PA'],['pennsylvania','state-college','State College','PA'],
['ohio','columbus','Columbus','OH'],['ohio','cleveland','Cleveland','OH'],['ohio','cincinnati','Cincinnati','OH'],['ohio','toledo','Toledo','OH'],
['ohio','akron','Akron','OH'],['ohio','dayton','Dayton','OH'],['ohio','youngstown','Youngstown','OH'],['ohio','canton','Canton','OH'],
['ohio','lorain','Lorain','OH'],['ohio','springfield','Springfield','OH'],['ohio','kettering','Kettering','OH'],
['illinois','chicago','Chicago','IL'],['illinois','aurora','Aurora','IL'],['illinois','naperville','Naperville','IL'],['illinois','joliet','Joliet','IL'],
['illinois','rockford','Rockford','IL'],['illinois','springfield','Springfield','IL'],['illinois','elgin','Elgin','IL'],
['illinois','peoria','Peoria','IL'],['illinois','champaign','Champaign','IL'],['illinois','waukegan','Waukegan','IL'],
['illinois','evanston','Evanston','IL'],['illinois','decatur','Decatur','IL'],['illinois','schaumburg','Schaumburg','IL'],
['georgia','atlanta','Atlanta','GA'],['georgia','augusta','Augusta','GA'],['georgia','columbus','Columbus','GA'],['georgia','savannah','Savannah','GA'],
['georgia','athens','Athens','GA'],['georgia','sandy-springs','Sandy Springs','GA'],['georgia','roswell','Roswell','GA'],
['georgia','macon','Macon','GA'],['georgia','johns-creek','Johns Creek','GA'],['georgia','warner-robins','Warner Robins','GA'],
['georgia','albany','Albany','GA'],['georgia','alpharetta','Alpharetta','GA'],['georgia','marietta','Marietta','GA'],
['georgia','valdosta','Valdosta','GA'],['georgia','rome','Rome','GA'],['georgia','statesboro','Statesboro','GA'],
['north-carolina','charlotte','Charlotte','NC'],['north-carolina','raleigh','Raleigh','NC'],['north-carolina','greensboro','Greensboro','NC'],
['north-carolina','durham','Durham','NC'],['north-carolina','winston-salem','Winston-Salem','NC'],['north-carolina','fayetteville','Fayetteville','NC'],
['north-carolina','cary','Cary','NC'],['north-carolina','wilmington','Wilmington','NC'],['north-carolina','high-point','High Point','NC'],
['north-carolina','greenville','Greenville','NC'],['north-carolina','asheville','Asheville','NC'],['north-carolina','concord','Concord','NC'],
['north-carolina','gastonia','Gastonia','NC'],['north-carolina','chapel-hill','Chapel Hill','NC'],
['south-carolina','charleston','Charleston','SC'],['south-carolina','columbia','Columbia','SC'],['south-carolina','north-charleston','North Charleston','SC'],
['south-carolina','mount-pleasant','Mount Pleasant','SC'],['south-carolina','rock-hill','Rock Hill','SC'],['south-carolina','greenville','Greenville','SC'],
['south-carolina','anderson','Anderson','SC'],['south-carolina','spartanburg','Spartanburg','SC'],['south-carolina','myrtle-beach','Myrtle Beach','SC'],
['south-carolina','florence','Florence','SC'],['south-carolina','aiken','Aiken','SC'],
['virginia','virginia-beach','Virginia Beach','VA'],['virginia','norfolk','Norfolk','VA'],['virginia','chesapeake','Chesapeake','VA'],
['virginia','richmond','Richmond','VA'],['virginia','newport-news','Newport News','VA'],['virginia','alexandria','Alexandria','VA'],
['virginia','hampton','Hampton','VA'],['virginia','roanoke','Roanoke','VA'],['virginia','portsmouth','Portsmouth','VA'],
['virginia','lynchburg','Lynchburg','VA'],['virginia','charlottesville','Charlottesville','VA'],['virginia','fredericksburg','Fredericksburg','VA'],
['tennessee','nashville','Nashville','TN'],['tennessee','memphis','Memphis','TN'],['tennessee','knoxville','Knoxville','TN'],
['tennessee','chattanooga','Chattanooga','TN'],['tennessee','clarksville','Clarksville','TN'],['tennessee','murfreesboro','Murfreesboro','TN'],
['tennessee','jackson','Jackson','TN'],['tennessee','johnson-city','Johnson City','TN'],['tennessee','franklin','Franklin','TN'],
['tennessee','hendersonville','Hendersonville','TN'],['tennessee','brentwood','Brentwood','TN'],['tennessee','kingsport','Kingsport','TN'],
['arizona','phoenix','Phoenix','AZ'],['arizona','tucson','Tucson','AZ'],['arizona','mesa','Mesa','AZ'],['arizona','chandler','Chandler','AZ'],
['arizona','gilbert','Gilbert','AZ'],['arizona','glendale','Glendale','AZ'],['arizona','scottsdale','Scottsdale','AZ'],
['arizona','peoria','Peoria','AZ'],['arizona','tempe','Tempe','AZ'],['arizona','surprise','Surprise','AZ'],['arizona','yuma','Yuma','AZ'],
['arizona','flagstaff','Flagstaff','AZ'],['arizona','avondale','Avondale','AZ'],['arizona','prescott','Prescott','AZ'],
['colorado','denver','Denver','CO'],['colorado','colorado-springs','Colorado Springs','CO'],['colorado','aurora','Aurora','CO'],
['colorado','fort-collins','Fort Collins','CO'],['colorado','lakewood','Lakewood','CO'],['colorado','thornton','Thornton','CO'],
['colorado','arvada','Arvada','CO'],['colorado','westminster','Westminster','CO'],['colorado','pueblo','Pueblo','CO'],
['colorado','centennial','Centennial','CO'],['colorado','boulder','Boulder','CO'],['colorado','greeley','Greeley','CO'],
['nevada','las-vegas','Las Vegas','NV'],['nevada','henderson','Henderson','NV'],['nevada','reno','Reno','NV'],
['nevada','north-las-vegas','North Las Vegas','NV'],['nevada','sparks','Sparks','NV'],['nevada','carson-city','Carson City','NV'],
['oregon','portland','Portland','OR'],['oregon','eugene','Eugene','OR'],['oregon','salem','Salem','OR'],['oregon','gresham','Gresham','OR'],
['oregon','hillsboro','Hillsboro','OR'],['oregon','beaverton','Beaverton','OR'],['oregon','bend','Bend','OR'],['oregon','medford','Medford','OR'],
['washington','seattle','Seattle','WA'],['washington','spokane','Spokane','WA'],['washington','tacoma','Tacoma','WA'],
['washington','vancouver','Vancouver','WA'],['washington','bellevue','Bellevue','WA'],['washington','kent','Kent','WA'],
['washington','everett','Everett','WA'],['washington','renton','Renton','WA'],['washington','kirkland','Kirkland','WA'],
['washington','bellingham','Bellingham','WA'],['washington','kennewick','Kennewick','WA'],['washington','auburn','Auburn','WA'],
['washington','yakima','Yakima','WA'],['washington','olympia','Olympia','WA'],['washington','bremerton','Bremerton','WA'],
['utah','salt-lake-city','Salt Lake City','UT'],['utah','west-valley-city','West Valley City','UT'],['utah','provo','Provo','UT'],
['utah','west-jordan','West Jordan','UT'],['utah','sandy','Sandy','UT'],['utah','orem','Orem','UT'],['utah','st-george','St. George','UT'],
['utah','ogden','Ogden','UT'],['utah','layton','Layton','UT'],['utah','logan','Logan','UT'],['utah','lehi','Lehi','UT'],
['idaho','boise','Boise','ID'],['idaho','meridian','Meridian','ID'],['idaho','nampa','Nampa','ID'],['idaho','idaho-falls','Idaho Falls','ID'],
['idaho','pocatello','Pocatello','ID'],['idaho','twin-falls','Twin Falls','ID'],['idaho','kuna','Kuna','ID'],
['montana','billings','Billings','MT'],['montana','missoula','Missoula','MT'],['montana','great-falls','Great Falls','MT'],
['montana','bozeman','Bozeman','MT'],['montana','helena','Helena','MT'],['montana','kalispell','Kalispell','MT'],
['wyoming','cheyenne','Cheyenne','WY'],['wyoming','casper','Casper','WY'],['wyoming','laramie','Laramie','WY'],['wyoming','rock-springs','Rock Springs','WY'],
['north-dakota','fargo','Fargo','ND'],['north-dakota','bismarck','Bismarck','ND'],['north-dakota','grand-forks','Grand Forks','ND'],['north-dakota','minot','Minot','ND'],
['south-dakota','sioux-falls','Sioux Falls','SD'],['south-dakota','rapid-city','Rapid City','SD'],['south-dakota','aberdeen','Aberdeen','SD'],
['south-dakota','brookings','Brookings','SD'],['south-dakota','watertown','Watertown','SD'],['south-dakota','mitchell','Mitchell','SD'],
['nebraska','omaha','Omaha','NE'],['nebraska','lincoln','Lincoln','NE'],['nebraska','bellevue','Bellevue','NE'],['nebraska','grand-island','Grand Island','NE'],
['nebraska','kearney','Kearney','NE'],['nebraska','fremont','Fremont','NE'],['nebraska','hastings','Hastings','NE'],['nebraska','north-platte','North Platte','NE'],
['kansas','wichita','Wichita','KS'],['kansas','overland-park','Overland Park','KS'],['kansas','topeka','Topeka','KS'],['kansas','olathe','Olathe','KS'],
['kansas','lawrence','Lawrence','KS'],['kansas','shawnee','Shawnee','KS'],['kansas','manhattan','Manhattan','KS'],['kansas','lenexa','Lenexa','KS'],
['kansas','salina','Salina','KS'],['kansas','hutchinson','Hutchinson','KS'],['kansas','garden-city','Garden City','KS'],
['oklahoma','oklahoma-city','Oklahoma City','OK'],['oklahoma','tulsa','Tulsa','OK'],['oklahoma','norman','Norman','OK'],
['oklahoma','broken-arrow','Broken Arrow','OK'],['oklahoma','edmond','Edmond','OK'],['oklahoma','moore','Moore','OK'],
['oklahoma','enid','Enid','OK'],['oklahoma','stillwater','Stillwater','OK'],['oklahoma','muskogee','Muskogee','OK'],
['oklahoma','bartlesville','Bartlesville','OK'],['oklahoma','shawnee','Shawnee','OK'],['oklahoma','lawton','Lawton','OK'],
['new-mexico','albuquerque','Albuquerque','NM'],['new-mexico','las-cruces','Las Cruces','NM'],['new-mexico','rio-rancho','Rio Rancho','NM'],
['new-mexico','santa-fe','Santa Fe','NM'],['new-mexico','roswell','Roswell','NM'],['new-mexico','farmington','Farmington','NM'],
['new-mexico','clovis','Clovis','NM'],['new-mexico','hobbs','Hobbs','NM'],['new-mexico','alamogordo','Alamogordo','NM'],
['louisiana','new-orleans','New Orleans','LA'],['louisiana','baton-rouge','Baton Rouge','LA'],['louisiana','shreveport','Shreveport','LA'],
['louisiana','lafayette','Lafayette','LA'],['louisiana','lake-charles','Lake Charles','LA'],['louisiana','kenner','Kenner','LA'],
['louisiana','bossier-city','Bossier City','LA'],['louisiana','monroe','Monroe','LA'],['louisiana','alexandria','Alexandria','LA'],
['arkansas','little-rock','Little Rock','AR'],['arkansas','fort-smith','Fort Smith','AR'],['arkansas','fayetteville','Fayetteville','AR'],
['arkansas','springdale','Springdale','AR'],['arkansas','jonesboro','Jonesboro','AR'],['arkansas','north-little-rock','North Little Rock','AR'],
['arkansas','conway','Conway','AR'],['arkansas','rogers','Rogers','AR'],['arkansas','pine-bluff','Pine Bluff','AR'],
['mississippi','jackson','Jackson','MS'],['mississippi','gulfport','Gulfport','MS'],['mississippi','southaven','Southaven','MS'],
['mississippi','hattiesburg','Hattiesburg','MS'],['mississippi','biloxi','Biloxi','MS'],['mississippi','meridian','Meridian','MS'],
['mississippi','tupelo','Tupelo','MS'],['mississippi','greenville','Greenville','MS'],['mississippi','vicksburg','Vicksburg','MS'],
['alabama','huntsville','Huntsville','AL'],['alabama','birmingham','Birmingham','AL'],['alabama','montgomery','Montgomery','AL'],
['alabama','mobile','Mobile','AL'],['alabama','tuscaloosa','Tuscaloosa','AL'],['alabama','hoover','Hoover','AL'],
['alabama','dothan','Dothan','AL'],['alabama','decatur','Decatur','AL'],['alabama','auburn','Auburn','AL'],
['kentucky','louisville','Louisville','KY'],['kentucky','lexington','Lexington','KY'],['kentucky','bowling-green','Bowling Green','KY'],
['kentucky','owensboro','Owensboro','KY'],['kentucky','covington','Covington','KY'],['kentucky','richmond','Richmond','KY'],
['kentucky','henderson','Henderson','KY'],['kentucky','frankfort','Frankfort','KY'],['kentucky','paducah','Paducah','KY'],
['kentucky','elizabethtown','Elizabethtown','KY'],['kentucky','danville','Danville','KY'],['kentucky','georgetown','Georgetown','KY'],
['indiana','indianapolis','Indianapolis','IN'],['indiana','fort-wayne','Fort Wayne','IN'],['indiana','evansville','Evansville','IN'],
['indiana','south-bend','South Bend','IN'],['indiana','carmel','Carmel','IN'],['indiana','fishers','Fishers','IN'],
['indiana','bloomington','Bloomington','IN'],['indiana','hammond','Hammond','IN'],['indiana','muncie','Muncie','IN'],
['indiana','lafayette','Lafayette','IN'],['indiana','terre-haute','Terre Haute','IN'],['indiana','kokomo','Kokomo','IN'],
['missouri','kansas-city','Kansas City','MO'],['missouri','st-louis','St. Louis','MO'],['missouri','springfield','Springfield','MO'],
['missouri','columbia','Columbia','MO'],['missouri','independence','Independence','MO'],['missouri','lee-s-summit',"Lee's Summit",'MO'],
['missouri','st-joseph','St. Joseph','MO'],['missouri','st-charles','St. Charles','MO'],['missouri','jefferson-city','Jefferson City','MO'],
['missouri','joplin','Joplin','MO'],['missouri','cape-girardeau','Cape Girardeau','MO'],
['iowa','des-moines','Des Moines','IA'],['iowa','cedar-rapids','Cedar Rapids','IA'],['iowa','davenport','Davenport','IA'],
['iowa','sioux-city','Sioux City','IA'],['iowa','waterloo','Waterloo','IA'],['iowa','council-bluffs','Council Bluffs','IA'],
['iowa','ames','Ames','IA'],['iowa','iowa-city','Iowa City','IA'],['iowa','dubuque','Dubuque','IA'],
['minnesota','minneapolis','Minneapolis','MN'],['minnesota','saint-paul','St. Paul','MN'],['minnesota','rochester','Rochester','MN'],
['minnesota','duluth','Duluth','MN'],['minnesota','bloomington','Bloomington','MN'],['minnesota','brooklyn-park','Brooklyn Park','MN'],
['minnesota','plymouth','Plymouth','MN'],['minnesota','woodbury','Woodbury','MN'],['minnesota','lakeville','Lakeville','MN'],
['minnesota','blaine','Blaine','MN'],['minnesota','eden-prairie','Eden Prairie','MN'],['minnesota','st-cloud','St. Cloud','MN'],
['wisconsin','milwaukee','Milwaukee','WI'],['wisconsin','madison','Madison','WI'],['wisconsin','green-bay','Green Bay','WI'],
['wisconsin','kenosha','Kenosha','WI'],['wisconsin','appleton','Appleton','WI'],['wisconsin','waukesha','Waukesha','WI'],
['wisconsin','eau-claire','Eau Claire','WI'],['wisconsin','oshkosh','Oshkosh','WI'],['wisconsin','janesville','Janesville','WI'],
['wisconsin','la-crosse','La Crosse','WI'],['wisconsin','sheboygan','Sheboygan','WI'],['wisconsin','wausau','Wausau','WI'],
['michigan','detroit','Detroit','MI'],['michigan','grand-rapids','Grand Rapids','MI'],['michigan','warren','Warren','MI'],
['michigan','sterling-heights','Sterling Heights','MI'],['michigan','ann-arbor','Ann Arbor','MI'],['michigan','lansing','Lansing','MI'],
['michigan','flint','Flint','MI'],['michigan','dearborn','Dearborn','MI'],['michigan','livonia','Livonia','MI'],
['michigan','troy','Troy','MI'],['michigan','westland','Westland','MI'],['michigan','kalamazoo','Kalamazoo','MI'],
['michigan','wyoming','Wyoming','MI'],['michigan','southfield','Southfield','MI'],['michigan','novi','Novi','MI'],
['massachusetts','boston','Boston','MA'],['massachusetts','worcester','Worcester','MA'],['massachusetts','springfield','Springfield','MA'],
['massachusetts','lowell','Lowell','MA'],['massachusetts','cambridge','Cambridge','MA'],['massachusetts','new-bedford','New Bedford','MA'],
['massachusetts','brockton','Brockton','MA'],['massachusetts','quincy','Quincy','MA'],['massachusetts','lynn','Lynn','MA'],
['massachusetts','fall-river','Fall River','MA'],['massachusetts','haverhill','Haverhill','MA'],['massachusetts','malden','Malden','MA'],
['connecticut','bridgeport','Bridgeport','CT'],['connecticut','new-haven','New Haven','CT'],['connecticut','hartford','Hartford','CT'],
['connecticut','stamford','Stamford','CT'],['connecticut','waterbury','Waterbury','CT'],['connecticut','norwalk','Norwalk','CT'],
['connecticut','danbury','Danbury','CT'],['connecticut','new-britain','New Britain','CT'],
['rhode-island','providence','Providence','RI'],['rhode-island','warwick','Warwick','RI'],['rhode-island','cranston','Cranston','RI'],
['rhode-island','pawtucket','Pawtucket','RI'],['rhode-island','newport','Newport','RI'],
['new-hampshire','manchester','Manchester','NH'],['new-hampshire','nashua','Nashua','NH'],['new-hampshire','concord','Concord','NH'],
['new-hampshire','dover','Dover','NH'],['new-hampshire','rochester','Rochester','NH'],['new-hampshire','keene','Keene','NH'],
['maine','portland','Portland','ME'],['maine','bangor','Bangor','ME'],['maine','lewiston','Lewiston','ME'],['maine','auburn','Auburn','ME'],
['vermont','burlington','Burlington','VT'],['vermont','rutland','Rutland','VT'],['vermont','barre','Barre','VT'],
['delaware','wilmington','Wilmington','DE'],['delaware','dover','Dover','DE'],['delaware','newark','Newark','DE'],
['maryland','baltimore','Baltimore','MD'],['maryland','annapolis','Annapolis','MD'],['maryland','frederick','Frederick','MD'],
['maryland','gaithersburg','Gaithersburg','MD'],['maryland','rockville','Rockville','MD'],['maryland','hagerstown','Hagerstown','MD'],
['west-virginia','charleston','Charleston','WV'],['west-virginia','huntington','Huntington','WV'],['west-virginia','morgantown','Morgantown','WV'],
['west-virginia','parkersburg','Parkersburg','WV'],['west-virginia','wheeling','Wheeling','WV'],['west-virginia','beckley','Beckley','WV'],
];

const JUNK_HOST = /(google|gstatic|facebook|instagram|twitter|x\.com|linkedin|youtube|tiktok|yelp|tripadvisor|bbb\.org|chamber|angies|homeadvisor|thumbtack|squareup|booksy|zocdoc|doximity|healthgrades|ratemds|opencare|birdeye|review|trustpilot|sitejabber|usmedspadirectory|spagrades|threebestrated|welil|yelp|mapquest|bing\.com|yahoo|aol|msn\.com|wikipedia|gov$|\.gov|mbc\.ca|wixsite|weebly|godaddysites|square\.site|myshopify|bigcommerce|wordpress\.com)/i;

function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  const existing = fs.readFileSync(SEEDS, 'utf8').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const knownHosts = new Set(existing.map(line => hostOf(line.split('|')[0]) || line).filter(Boolean));
  const additions = [];
  let fetched = 0, okPages = 0;
  for (const [stateSlug, citySlug, city, st] of CITIES) {
    const url = `https://usmedspadirectory.com/${stateSlug}/${citySlug}`;
    fetched++;
    let html = '';
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(20000), headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) MedspaDeskResearch/1.0' } });
      if (!r.ok) { console.log(`skip ${url} ${r.status}`); continue; }
      html = await r.text();
      okPages++;
    } catch (e) { console.log(`ERR ${url}: ${e.message}`); continue; }
    const hrefs = [...html.matchAll(/href="(https?:\/\/[^"]+)"/gi)].map(m => m[1]);
    const seenThisCity = new Set();
    for (const href of hrefs) {
      const host = hostOf(href);
      if (!host || !host.includes('.')) continue;
      if (JUNK_HOST.test(host)) continue;
      if (/^ssl\./i.test(host)) continue;
      const rootHost = host;
      if (knownHosts.has(rootHost) || seenThisCity.has(rootHost)) continue;
      let root;
      try { const u = new URL(href); root = `${u.protocol}//${u.host}/`; } catch { continue; }
      seenThisCity.add(rootHost);
      knownHosts.add(rootHost);
      additions.push(`${root} | ${city} | ${st}`);
    }
    if (fetched % 25 === 0) console.log(`harvested ${fetched}/${CITIES.length} pages ok=${okPages} newSeeds=${additions.length}`);
    await sleep(250);
  }
  if (additions.length) {
    fs.appendFileSync(SEEDS, additions.join('\n') + '\n');
  }
  console.log(JSON.stringify({ pagesTried: fetched, pagesOk: okPages, newSeedsAdded: additions.length, totalSeedsNow: existing.length + additions.length }, null, 2));
}

main().catch(err => { console.error(err.message || err); process.exit(1); });
