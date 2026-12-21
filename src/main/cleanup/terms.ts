import { termKey } from '../../shared/text';

/**
 * Developer vocabulary: the correct spelling, then the ways Whisper writes it down when a Turkish
 * speaker says it. Spaces do not matter ("bek end" and "bekend" are the same entry) and Turkish
 * endings are handled by the matcher, so only the bare word is listed.
 *
 * Every spelling is checked against a Turkish dictionary in terms.test.ts. Words that also mean
 * something in Turkish (branş, bağ, nal, yarın, git…) must stay out.
 */
const NAMES: string[][] = [
  ['Supabase', 'supabeys', 'süpabeys', 'supabays', 'supabes', 'superbase', 'süperbeys'],
  [
    'PostgreSQL',
    'postgressql',
    'postgreeskuel',
    'postgresequel',
    'postgraysql',
    'postgresikuel',
    'postgreesküel',
  ],
  ['Postgres', 'postgıres', 'posgres', 'postgires'],
  ['MySQL', 'mayeskuel', 'maysikuel', 'mayeskuul'],
  ['SQLite', 'eskuelayt', 'sikuelayt', 'eskuellayt'],
  ['MongoDB', 'mongodibi', 'mongo'],
  ['Redis', 'rediz', 'redıs'],
  ['Prisma', 'prizmaorm'],
  ['Firebase', 'fayırbeys', 'fayrbeys', 'fayerbeys'],
  ['Elasticsearch', 'elastiksörç', 'elastiksearch'],
  ['Next.js', 'nextjs', 'nextceyes', 'nekstceyes', 'nekstjs', 'neksceyes'],
  ['Node.js', 'nodejs', 'nodceyes', 'noudceyes', 'nodjs'],
  ['React', 'riekt', 'riyekt', 'riyakt', 'reakt', 'riakt'],
  ['React Native', 'riektneytiv', 'riyektneytiv', 'reactneytiv', 'reaktneytiv', 'riaktneytiv'],
  ['Vue.js', 'vuejs', 'viyuceyes'],
  ['Angular', 'engılır', 'angılır', 'engular'],
  ['Svelte', 'sıvelt', 'svelt'],
  ['Vite', 'vitejs'],
  ['Vitest', 'vaytest', 'vaytst', 'vaytest'],
  ['Vercel', 'versel', 'vörsel', 'versell', 'vercell', 'wersel'],
  ['Netlify', 'netlifay', 'netlifi'],
  ['Tailwind', 'teylvind', 'telvind', 'taylvind', 'teylwind', 'tailvind'],
  ['TypeScript', 'taypskript', 'tayskript', 'typeskript', 'taypıskript', 'taypscript'],
  ['JavaScript', 'cavaskript', 'javaskript', 'cavaıskript', 'cavascript'],
  ['Python', 'paytın', 'paytan'],
  ['Django', 'cango', 'jango'],
  ['FastAPI', 'festeypiay', 'fasteypiay', 'festapi'],
  ['Docker', 'dokır', 'dakır', 'doker'],
  ['Kubernetes', 'kubernetis', 'kübernetes', 'kubernetıs', 'kübernetis'],
  ['GitHub', 'githap', 'githab'],
  ['GitHub Actions', 'githubekşıns', 'githubakşıns', 'githubakşins', 'githapekşıns', 'gitabekşıns'],
  ['GitLab', 'gitleb'],
  ['VS Code', 'vieskod', 'veskod', 'viescode', 'vskod'],
  ['Copilot', 'kopaylıt', 'kopaylot', 'kopaylat'],
  ['ChatGPT', 'çatcipiti', 'çetcipiti', 'chatcipiti', 'chatjipiti', 'çatgpt', 'çetgpt'],
  ['OpenAI', 'openeyay', 'opıneyay', 'opneyay'],
  ['Claude', 'klod', 'kılod'],
  ['Claude Code', 'klodkod', 'klotkod', 'klodcode', 'claudekod', 'cloudcode'],
  ['Zustand', 'zuştand', 'zustant'],
  ['Zod'],
  ['Redux', 'ridaks', 'redaks', 'riduks'],
  ['GraphQL', 'grafkuel', 'grafküel', 'grafql', 'graphkuel', 'grefkuel'],
  ['WebSocket', 'vebsoket', 'websoket', 'vebsakıt', 'websakıt', 'websoketi'],
  ['ESLint', 'eslint', 'ieslint'],
  ['Playwright', 'pleyrayt', 'pleyvrayt', 'playrayt'],
  ['Webpack', 'vebpek', 'webpek'],
  ['Cloudflare', 'klaudfler', 'klaudfleyr', 'klavdfler', 'cloudfler'],
  ['AWS', 'eydabılyues', 'eydabılyuves', 'eydablyues'],
  ['AWS Lambda', 'awslam', 'awslamda', 'awslambda', 'eydabılyueslambda'],
  ['Lambda', 'lamda'],
  ['nginx', 'enginiks', 'enginix', 'encinks', 'nginks', 'enciniks'],
  ['npm', 'enpiem', 'enpiyem'],
  ['pnpm', 'pienpiem'],
  ['API', 'eypiay', 'eypiyay'],
  ['JSON', 'ceyson', 'jeyson', 'ceysın', 'jeysın'],
  ['JWT', 'ceydabılyuti', 'jeydabılyuti', 'ceydablyuti'],
  ['CSS', 'siesses', 'siyeses', 'cesese'],
  ['HTML', 'eyçtiemel', 'haşetemele', 'eyçtiyemel'],
  ['SQL', 'eskuel', 'esküel', 'sikuel'],
  ['SSH', 'eseseyç', 'eseseyc'],
  ['CRUD', 'krud', 'krad', 'krat', 'crowd', 'kıradı'],
  ['CORS', 'korz', 'siyoares', 'kors', 'corse'],
  ['LLM', 'elelem', 'elelemi'],
  ['UI', 'yuay'],
  ['UX', 'yueks'],
  ['URL', 'yuarel', 'uarel'],
  ['SDK', 'esdikey'],
  ['CLI', 'siyelay'],
  ['useEffect', 'yuzefekt', 'yusefekt', 'useefekt', 'yüzefekt', 'yuzeffect', 'yusifekt'],
  ['useState', 'yuzsteyt', 'yussteyt', 'yusteyt', 'usesteyt', 'yüzsteyt'],
  ['useMemo', 'yuzmemo', 'yusmemo'],
  ['useRef', 'yuzref', 'yusref'],
  ['useCallback', 'yuzkolbek', 'yuskolbek', 'usekolbek'],
  ['useContext', 'yuzkontekst', 'yuskontekst', 'usekontekst'],
  ['onClose', 'onklos', 'onkloz'],
  ['onClick', 'onklik'],
  ['onChange', 'onçeync', 'onçeynç'],
  ['onSubmit', 'onsabmit'],
];

const WORDS: string[][] = [
  [
    'component',
    'komponent',
    'kompanent',
    'kampanent',
    'kompanınt',
    'komponınt',
    'kımponınt',
    'kompenent',
  ],
  ['commit', 'kamit', 'kommit', 'committee', 'comit'],
  ['push', 'puş'],
  [
    'pull request',
    'pulrikuest',
    'pulrikvest',
    'pullrikuest',
    'pulrequest',
    'pulrikyuest',
    'pulrikuvest',
  ],
  ['merge', 'mörç', 'mörc', 'merç', 'merch', 'mörj', 'mörge'],
  ['branch', 'brenç', 'brenc', 'brench', 'brançh', 'bıranç', 'bırenç'],
  ['rebase', 'ribeys', 'rebays', 'rebayz', 'ribeyz', 'rebeys', 'ribase'],
  ['deploy', 'diploy', 'dıploy', 'deploi', 'diploi'],
  ['deployment', 'diploymınt', 'deploymınt', 'diployment'],
  ['revert', 'rivört', 'revört', 'rivert', 'reward', 'rivord'],
  [
    'cherry-pick',
    'çerripik',
    'çeripik',
    'cherrypick',
    'charliepick',
    'charliepickup',
    'çarlipik',
    'cherrypickup',
  ],
  ['endpoint', 'endpoynt', 'andpoint', 'endpoyint', 'endpoind'],
  ['backend', 'bekend', 'beckend', 'bekınd', 'bakend', 'bekan', 'bekant'],
  ['frontend', 'frontent', 'frantend', 'frontınd', 'frondend'],
  ['fullstack', 'fulstek', 'fulstak'],
  ['refactor', 'rifaktör', 'refaktör', 'rifektır', 'refektör', 'refactör', 'refaktor', 'rifaktor'],
  ['debug', 'dibag', 'debag', 'dibak'],
  ['state', 'steyt', 'isteyt'],
  ['async', 'esink', 'eysink', 'eysenk', 'eysinc', 'asink', 'eysinki', 'asynki'],
  ['await', 'aveyt', 'avayt', 'eveyt', 'evayt', 'eweyt'],
  ['promise', 'pramis', 'promisi', 'pramıs', 'pıramis'],
  ['callback', 'kolbek', 'kolbak', 'kalbek'],
  ['array', 'erey', 'ırey', 'arey'],
  ['object', 'obcekt', 'abcekt', 'objekt'],
  ['string', 'sıtring', 'istring'],
  ['boolean', 'buliyın', 'bulyan', 'boolıyan'],
  ['interface', 'interfeys', 'intırfeys', 'ınterfeys', 'enterfeys'],
  ['database', 'deytabeys', 'databeys', 'deytabays', 'detabeys'],
  ['query', 'kueri', 'kuveri', 'küeri', 'kuyeri', 'kuweri'],
  ['schema', 'sıkima', 'skima'],
  ['migration', 'maygreyşın', 'migreyşın', 'maygreyşin', 'migreyşin', 'maygrayşın'],
  ['token', 'tokın', 'toukın', 'tokin'],
  ['cache', 'keyş'],
  ['container', 'konteynır', 'kınteynır'],
  ['compose', 'kompoz', 'kompouz', 'kımpoz'],
  ['workflow', 'vörkflov', 'workflov', 'vörkflow', 'workfılov'],
  ['pipeline', 'payplayn', 'paypılayn', 'paypleyn'],
  ['bundle', 'bandıl', 'bandl', 'bandıll'],
  ['unit test', 'yunittest', 'ünittest', 'yünittest'],
  ['server', 'sörvır', 'servır', 'sörver', 'sörvir'],
  ['client', 'klayınt', 'klaynt', 'klayent'],
  ['request', 'rikuest', 'rikvest', 'rikyuest', 'rekuest'],
  ['response', 'rispons', 'respons', 'rıspons'],
  ['header', 'hedır', 'hedar'],
  ['cookie', 'kuki', 'kuuki'],
  ['session', 'seşın', 'seyşın', 'seşin'],
  [
    'local storage',
    'lokalstoric',
    'lokalstoriç',
    'lokalstorıç',
    'lokalstorıc',
    'localstoric',
    'lokalstorage',
    'lokalstoreç',
    'lokalstorej',
  ],
  ['middleware', 'midılveyr', 'midılver', 'midilver', 'midilveyr'],
  ['router', 'rutır', 'rautır', 'rauter'],
  ['layout', 'leyaut', 'leyavt', 'layaut', 'leyout'],
  ['dropdown', 'dropdavn', 'dıropdavn', 'dropdaun'],
  ['navbar', 'nevbar', 'navıbar'],
  ['sidebar', 'saydbar', 'saytbar'],
  ['tooltip', 'tultip'],
  ['padding', 'peding', 'pedding', 'pading', 'pedink'],
  ['flexbox', 'fleksboks', 'fleksbox', 'flekısboks'],
  ['dark mode', 'darkmod', 'darkmot', 'darkmoud', 'dartmode', 'dartmod'],
  ['responsive', 'risponsiv', 'responsiv', 'rısponsiv'],
  ['breakpoint', 'breykpoynt', 'brekpoynt', 'breykpoint'],
  ['framework', 'freymvörk', 'freymwork', 'freymvork', 'frameworkü'],
  ['library', 'laybreri', 'laybrıri'],
  ['package', 'pekiç', 'pekıç', 'pekic'],
  ['repository', 'ripozitori', 'repozitori', 'ripazitori', 'repozitıri'],
  ['issue', 'işyu', 'isyu', 'işu'],
  ['staging', 'steycing', 'steyçing', 'steyjing'],
  ['production', 'prodakşın', 'pırodakşın', 'prodakşin'],
  ['environment', 'envayrımınt', 'envayronment', 'envayrınmınt', 'invayrınmınt', 'envayrıment'],
  [
    'environment variable',
    'envayrımıntveriyıbıl',
    'envayronmentveriyıbıl',
    'environmentveriyıbıl',
    'envayrınmıntveriyıbıl',
  ],
  ['feature', 'fiçır', 'fiçur', 'fiiçır'],
  [
    'lazy loading',
    'leyziloding',
    'leyzilodink',
    'leziloding',
    'lezilodink',
    'lezilodin',
    'leyzilodin',
  ],
  ['scroll', 'sıkrol', 'iskrol'],
  ['webhook', 'vebhuk', 'webhuk'],
  ['retry', 'ritray', 'ritıray', 'retray', 'ritra', 'ritrai'],
  ['timeout', 'taymaut', 'taymavt', 'taymout'],
  ['rate limit', 'reytlimit', 'reyitlimit', 'raytlimit', 'reactlimit', 'raitlimit'],
  ['payload', 'peylod', 'peyload', 'peyloud'],
  ['prompt', 'promt', 'pıromt', 'pıromıt', 'pirompt'],
  ['agent', 'eycınt', 'eycent', 'eyjınt', 'eyjent'],
  ['embedding', 'embeding', 'imbeding', 'imbedding'],
  ['dataset', 'deytaset', 'detaset'],
  [
    'regex',
    'recex',
    'receks',
    'regeks',
    'rijeks',
    'ricıks',
    'rejects',
    'rejeks',
    'rejekst',
    'receksi',
  ],
  ['validation', 'valideyşın', 'validayşın', 'valideyşin'],
  ['provider', 'provaydır', 'pırovaydır', 'provayder'],
  ['context', 'kantekst'],
  ['handler', 'hendlır', 'hendler', 'handlır'],
  ['resolver', 'rizolvır', 'resolvır', 'risolvır'],
  ['stream', 'striim', 'sıtrim', 'istrim'],
  ['slider', 'slaydır', 'sılaydır', 'islaydır'],
  ['render', 'rendır'],
  ['crash loop', 'kreşlup', 'kreşloop', 'kıreşlup', 'crashlup'],
  ['capture', 'kepçır', 'kepçur'],
  ['CORS hatası', 'coresatısı', 'corsatası', 'korsatası', 'korsatısı', 'coreatası'],
  ['Zod schema', 'zotşıması', 'zotşeması', 'zodşeması', 'zotşema'],
  ['config', 'konfig', 'kanfig', 'konfik'],
];

/** English words that are also product names. They get a capital only in Turkish text. */
const EVERYDAY = new Set([
  'React',
  'React Native',
  'Tailwind',
  'Angular',
  'Svelte',
  'Lambda',
  'CORS',
  'CRUD',
]);
/** "use state" and "on change" are ordinary English unless they were written as one word. */
const CAMEL = /^(?:use|on)[A-Z]/;

/** Turkish words that look like a listed spelling plus an ending. */
const TURKISH = new Set(['kompoze']);

const squash = (text: string) => termKey(text).replace(/[^\p{L}\p{N}]/gu, '');

interface Entry {
  written: string;
  exact: boolean;
}
const spoken = new Map<string, Entry>();
const cased = new Map<string, Entry>();
for (const [written, ...forms] of [...NAMES, ...WORDS]) {
  spoken.set(squash(written), { written, exact: true });
  for (const form of forms) spoken.set(squash(form), { written, exact: false });
  if (/[A-Z]/.test(written) && /^[\x20-\x7e]+$/.test(written) && !EVERYDAY.has(written))
    cased.set(squash(written), { written, exact: true });
}
cased.set('superbase', { written: 'Supabase', exact: false });
const longest = Math.max(...[...spoken.keys()].map((key) => key.length));

export const productNames = NAMES.map(([written]) => written).filter((name) => /[A-Z]/.test(name));
/** Every listed spelling, for the dictionary check. */
export const spokenForms = [...spoken].map(([key, { written }]) => ({ key, written }));

// plural, then possessive, then case: "component" + "ler" + "in" + "den"
const ENDING =
  /^(?:l[ae]r)?(?:[ıiuü]m(?:[ıiuü]z)?|[ıiuü]n(?:[ıiuü]z)?|s?[ıiuü])?(?:n?[ıiuü]n|[yn]?[ıiuü]|[yn]?[ae]|n?[dt][ae]n?|y?l[ae])?$/u;
// Whisper glues the helper verb on: "merge'et", "deploy'edelim".
const HELPER = /^(?:et|ed|yap|at(?:$|t|[ıa])|ol)/u;
const WORD = /[\p{L}\p{N}]+(?:[.'’-][\p{L}\p{N}]+)*/gu;

function capital(written: string, original: string, opens: boolean) {
  const plain = written === written.toLowerCase() && !/^(?:npm|pnpm|nginx)$/.test(written);
  return plain && opens && original[0] !== original[0].toLocaleLowerCase('tr')
    ? written[0].toUpperCase() + written.slice(1)
    : written;
}

/**
 * Writes developer terms the way developers write them. In Turkish text it also undoes phonetic
 * spellings and keeps the Turkish ending: "brenci" → "branch'i", "supabeysde" → "Supabase'de".
 * English text only gets the casing of unmistakable product names, because "react" and "merch"
 * are ordinary English words.
 */
export function technicalTerms(text: string, turkish: boolean): string {
  const table = turkish ? spoken : cased;
  const words = Array.from(text.matchAll(WORD), (m) => ({ text: m[0], at: m.index }));
  let out = '';
  let copied = 0;
  for (let i = 0; i < words.length; i++) {
    const first = words[i];
    let hit: { end: number; value: string; dotted: boolean } | undefined;
    let joined = '';
    for (let n = 0; n < 5 && i + n < words.length; n++) {
      const word = words[i + n];
      // Only a space or a hyphen may separate the parts of one term.
      if (
        n &&
        !/^[ \u00a0-]$/u.test(
          text.slice(words[i + n - 1].at + words[i + n - 1].text.length, word.at),
        )
      )
        break;
      const [stem, ...endings] = word.text.split(/['’]/u);
      const before = joined;
      joined += squash(stem);
      if (joined.length > longest + 9) break;
      const found = lookup(table, before, squash(stem), n > 0, turkish);
      if (found && (turkish || !n || !CAMEL.test(found.entry.written))) {
        const ending = found.ending || endings.join('');
        const opens = /(?:^|[.!?]\s+|\n)$/u.test(text.slice(0, first.at));
        const original = text.slice(first.at, word.at + word.text.length);
        // "Server Bey" is a person; a capital on a correctly spelled everyday word is left alone.
        const same =
          found.entry.exact && !n && original.toLowerCase().startsWith(found.entry.written);
        const written = same
          ? original.slice(0, found.entry.written.length)
          : capital(found.entry.written, first.text, opens);
        // "Graph Q.L. resolver" spells the letters out; the last dot belongs to them.
        const dotted =
          /^\p{L}(?:\.\p{L})+$/u.test(word.text) && text[word.at + word.text.length] === '.';
        hit = {
          end: i + n,
          dotted,
          value:
            found.entry.exact && !found.ending && !n && original.startsWith(written)
              ? original
              : written + (ending ? (HELPER.test(ending) ? ' ' : "'") + ending : ''),
        };
      }
      if (endings.length) break;
    }
    if (!hit) continue;
    out += text.slice(copied, first.at) + hit.value;
    copied = words[hit.end].at + words[hit.end].text.length + Number(hit.dotted);
    i = hit.end;
  }
  out += text.slice(copied);
  if (!turkish) return out;
  return (
    out
      // The hook in "useEffect hook'unu" is heard as "hukuk", which is law in Turkish.
      .replace(/(use\p{Lu}\w+) huk(?:uk)?u?['’]?(\p{L}*)/gu, (_, hook: string, ending: string) =>
        ending ? `${hook} hook'${ending.replace(/^n/u, 'un')}` : `${hook} hook`,
      )
      // A status code "döner" when a server returns it; a translator would make it spin.
      .replace(
        /(?<=(?<!\p{N})[1-5]\d\d (?:hatası )?)dön(?=üyor|dü|ecek|er(?!\p{L})|erse|mesin|sün|üyorsa)/gu,
        'veri',
      )
      // "Cloud'a şunu sor" asks an assistant, not a data centre.
      .replace(
        /(?<!\p{L})Cloud(?=['’](?:a|dan|un)(?!\p{L})[^.!?]*(?:prompt|sor|söyle|iste))/gu,
        'Claude',
      )
  );
}

function lookup(
  table: Map<string, Entry>,
  before: string,
  stem: string,
  several: boolean,
  turkish: boolean,
): { entry: Entry; ending: string } | undefined {
  const key = before + stem;
  const whole = table.get(key);
  // Two short Turkish words must not add up to a term by accident.
  if (whole && (!several || key.length >= 5)) return { entry: whole, ending: '' };
  if (!turkish) return undefined;
  for (let cut = key.length - 1; cut >= Math.max(5, before.length + 1); cut--) {
    const entry = table.get(key.slice(0, cut));
    if (!entry || !ENDING.test(key.slice(cut)) || TURKISH.has(key)) continue;
    return { entry, ending: key.slice(cut) };
  }
  return undefined;
}
