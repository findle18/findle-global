// Canada-wide pre-construction (Sam, Dec 17, 2026): province for a
// stored city value. No province column exists on c21_portal_listings,
// so this maps known catalogue cities; unknown cities return null and
// are excluded from a province-filtered view (never guessed).
export const PROVINCES = [
  { code: 'ON', name: 'Ontario' },
  { code: 'BC', name: 'British Columbia' },
  { code: 'AB', name: 'Alberta' },
  { code: 'QC', name: 'Quebec' },
  { code: 'MB', name: 'Manitoba' },
  { code: 'SK', name: 'Saskatchewan' },
  { code: 'NS', name: 'Nova Scotia' },
  { code: 'NB', name: 'New Brunswick' },
  { code: 'PE', name: 'Prince Edward Island' },
  { code: 'NL', name: 'Newfoundland and Labrador' },
] as const;
export type ProvinceCode = (typeof PROVINCES)[number]['code'];

const CITIES: Record<ProvinceCode, string[]> = {
  ON: ['toronto','etobicoke','mississauga','brampton','vaughan','markham','richmond hill','oakville','burlington','milton','caledon','bolton','georgetown','halton hills','hamilton','london','kitchener','waterloo','cambridge','guelph','barrie','innisfil','whitby','oshawa','pickering','ajax','clarington','bowmanville','newmarket','aurora','king','king city','nobleton','stouffville','whitchurch-stouffville','east gwillimbury','georgina','bradford','bradford west gwillimbury','new tecumseth','alliston','adjala-tosorontio','orangeville','erin','centre wellington','fergus','elora','woodstock','stratford','brantford','brant','paris','caledonia','dunnville','niagara falls','niagara-on-the-lake','st. catharines','st catharines','thorold','welland','fort erie','ottawa','stittsville','kingston','belleville','prince edward county','peterborough','lindsay','cobourg','port hope','uxbridge','scugog','bracebridge','huntsville','collingwood','the blue mountains','wasaga beach','springwater','severn','orillia','midland','penetanguishene','pembroke','arnprior','carleton place','kemptville','brockville','cornwall','windsor','chatham','sarnia','st. thomas','tillsonburg','simcoe','owen sound','hanover','walkerton','kincardine','goderich','wilmot','woolwich','west grey','clearview','grand valley','mount forest','mount elgin','bancroft','haliburton','gravenhurst','port colborne','grimsby','lincoln','pelham','wainfleet','haldimand','norfolk','leamington','amherstburg','tecumseh','lakeshore','essex','lasalle'],
  BC: ['vancouver','west vancouver','north vancouver','burnaby','richmond','surrey','langley','langley township','coquitlam','port coquitlam','port moody','new westminster','delta','white rock','maple ridge','pitt meadows','abbotsford','mission','chilliwack','hope','squamish','whistler','pemberton','victoria','saanich','langford','colwood','sooke','nanaimo','parksville','qualicum beach','courtenay','comox','campbell river','port alberni','duncan','ladysmith','kelowna','west kelowna','vernon','penticton','kamloops','prince george','cranbrook','nelson','revelstoke','salmon arm','merritt','quesnel','williams lake','fort st. john','dawson creek','terrace','prince rupert','smithers','golden','invermere','kimberley','fernies','fernie','osoyoos','oliver','summerland','peachland','lake country','coldstream','armstrong','enderby','sorrento','blind bay','sicamous'],
  AB: ['calgary','airdrie','chestermere','rocky view county','cochrane','okotoks','high river','canmore','banff','edmonton','st. albert','sherwood park','strathcona county','spruce grove','stony plain','leduc','beaumont','fort saskatchewan','devon','morinville','red deer','sylvan lake','lacombe','ponoka','wetaskiwin','camrose','lloydminster','grande prairie','fort mcmurray','wood buffalo','lethbridge','medicine hat','brooks','taber','coaldale','raymond','cardston','pincher creek','crowsnest pass','drumheller','old saskatchewan','old saskatchewan landing','stettler','rocky mountain house','drayton valley','edson','hinton','jasper','whitecourt','slave lake','cold lake','bonnyville','vegreville','vermilion','wainwright','provost','hanna','three hills','innisfail','olds','sundre','carstairs','crossfield','irricana','langdon','strathmore','vulcan','nanton','claresholm','fort macleod','sparwood'],
  QC: ['montreal','laval','longueuil','brossard','saint-lambert','boucherville','sainte-julie','saint-bruno-de-montarville','terrebonne','mascouche','repentigny','blainville','mirabel','saint-jerome','saint-jérôme','sainte-therese','boisbriand','rosemere','deux-montagnes','saint-eustache','vaudreuil-dorion','pincourt','saint-lazare','hudson','chateauguay','mercier','saint-constant','delson','candiac','la prairie','saint-philippe','quebec city','québec','levis','lévis','saint-augustin-de-desmaures','l\'ancienne-lorette','sainte-brigitte-de-laval','gatineau','sherbrooke','trois-rivieres','trois-rivières','saguenay','drummondville','granby','saint-hyacinthe','saint-jean-sur-richelieu','victoriaville','rimouski','rouyn-noranda','val-d\'or','sept-iles','sept-îles','baie-comeau','alma','shawinigan','joliette','salaberry-de-valleyfield','saint-georges','thetford mines','riviere-du-loup','rivière-du-loup','mont-tremblant','sainte-agathe-des-monts','saint-sauveur','bromont','cowansville','magog','coaticook','sorel-tracy','saint-lin-laurentides','lachute','hawkesbury'],
  MB: ['winnipeg','brandon','steinbach','thompson','portage la prairie','winkler','selkirk','morden','dauphin','flin flon','the pas','stonewall','niverville','oakbank','east st. paul','west st. paul','headingley','lorette','ile des chenes','st. adolphe','la salle','sanford','carman','altona','gimli','beausejour','neepawa','minnedosa','virden','souris','killarney','swan river','roblin','russell'],
  SK: ['saskatoon','regina','prince albert','moose jaw','swift current','yorkton','north battleford','estevan','weyburn','lloydminster','warman','martensville','melfort','humboldt','kindersley','meadow lake','nipawin','tisdale','melville','canora','battleford','white city','pilot butte','balgonie','emerald park','langham','dalmeny','osler','clark\'s crossing','dundurn','colonsay','lanigan','watrous','rosetown','biggar','unity','kerrobert','macklin','asssiniboia','assiniboia','gull lake','maple creek','shaunavon'],
  NS: ['halifax','dartmouth','bedford','sydney','truro','new glasgow','glace bay','kentville','amherst','bridgewater','yarmouth','antigonish','wolfville','windsor','lunenburg','mahone bay','chester','shelburne','liverpool','digby','annapolis royal','middleton','berwick','stellarton','westville','pictou','port hawkesbury','north sydney','sydney mines','dominion','louisbourg','baddeck','ingonish','cheticamp','middle sackville','lower sackville','beaver bank','fall river','waverley','cole harbour','eastern passage','spryfield','herring cove','tantallon','hubbards'],
  NB: ['moncton','saint john','fredericton','dieppe','riverview','miramichi','edmundston','bathurst','campbellton','oromocto','quispamsis','rothesay','grand bay-westfield','hampton','sussex','shediac','bouctouche','richibucto','tracadie','caraquet','shippagan','grand falls','woodstock','perth-andover','st. stephen','st. andrews','sackville','amherst','dorchester','petitcodiac','salisbury','hillsborough','alma','st. george','blacks harbour','minto','chipman','doaktown','blackville','rogersville','negua c','neguac','kedgwick','saint-quentin','clair','saint-leonard'],
  PE: ['charlottetown','summerside','stratford','cornwall','montague','kensington','souris','alberton','tignish','o\'leary','tyne valley','crapaud','borden-carleton','kinkora','miscouche','wellington','abrams village','murray harbour','georgetown','cardigan','st. peters bay','morell','mount stewart','hunter river','north rustico','cavendish','stanley bridge'],
  NL: ['st. john\'s','mount pearl','paradise','conception bay south','corner brook','grand falls-windsor','gander','labrador city','happy valley-goose bay','bay roberts','carbonear','clarenville','marystown','stephenville','deer lake','pasadena','bishop\'s falls','lewisporte','springdale','baie verte','twillingate','bonavista','port aux basques','channel-port aux basques','burin','grand bank','fortune','plancentia','placentia','bay bulls','witless bay','torbay','portugal cove-st. philip\'s','pouch cove','flatrock','logy bay-middle cove-outer cove','petty harbour-maddox cove'],
};
const MAP = new Map<string, ProvinceCode>();
for (const [code, cities] of Object.entries(CITIES) as [ProvinceCode, string[]][]) {
  for (const c of cities) if (!MAP.has(c)) MAP.set(c, code);
}
export function provinceForCity(city: string | null | undefined): ProvinceCode | null {
  if (!city) return null;
  return MAP.get(city.trim().toLowerCase()) ?? null;
}
export function isProvinceCode(v: string | null | undefined): v is ProvinceCode {
  return !!v && PROVINCES.some((p) => p.code === v.toUpperCase());
}

// Ranking rule (Sam, Dec 17, 2026): GTA + surrounding first, then the
// rest of Ontario, then other provinces. Unknown city sits between
// Ontario and other provinces (never guessed into a province).
const GTA_SURROUNDING = new Set([
  'toronto','etobicoke','mississauga','brampton','vaughan','markham','richmond hill',
  'oakville','burlington','milton','caledon','bolton','georgetown','halton hills',
  'hamilton','whitby','oshawa','pickering','ajax','clarington','bowmanville','newmarket',
  'aurora','king','king city','nobleton','stouffville','whitchurch-stouffville',
  'east gwillimbury','georgina','bradford','bradford west gwillimbury','uxbridge','scugog',
  'guelph','kitchener','waterloo','cambridge','orangeville','erin','centre wellington',
  'fergus','elora','barrie','innisfil','new tecumseth','alliston','adjala-tosorontio',
  'niagara falls','niagara-on-the-lake','st. catharines','st catharines','thorold',
  'welland','fort erie','grimsby','lincoln','pelham','brantford','brant','paris',
]);
export function regionRank(city: string | null | undefined): number {
  const c = (city || '').trim().toLowerCase();
  if (GTA_SURROUNDING.has(c)) return 0;
  const prov = provinceForCity(city);
  if (prov === 'ON') return 1;
  if (prov === null) return 2;
  return 3;
}
