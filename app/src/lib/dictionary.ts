/**
 * Built-in English spelling dictionary and thesaurus for HI Office.
 * HI-owned list and rule engine; no third-party spelling engine is used.
 * Inflected forms are resolved with suffix rules in spelling.ts.
 */

const BASE_WORDS = `
a able about above accept according account across act action active activity actual add
address admin after again against age agency agent ago agree agreement ahead all allow almost
alone along already also although always among amount analysis and animal another answer any
anyone anything appear apply approach area argue arm around arrive art article as ask aspect
assist at attack attention audience author authority available avoid away baby back bad bag
ball bank bar base be beat beautiful because become bed before begin behavior behind believe
benefit best better between beyond big bill billion bit black blood blue board body book born
both box boy break bring brother budget build building business but buy by call camera camp
can cancer capital car card care career carry case catch cause cell center central century
certain certainly chair challenge chance change character charge check child choice choose
church citizen city civil claim class clear clearly clock close coach cold collection college
color come commercial common community company compare computer concern condition conference
congress consider contain continue control cost could country couple course court cover create
crime cultural culture cup current customer cut dark data daughter day dead deal death debate
decade decide decision deep defense degree describe design despite detail determine develop
development die difference different difficult dinner direction director discover discuss
disease do doctor dog door down draw dream drive drop drug during each early east easy eat
economic economy edge education effect effort eight either election else employee end energy
enjoy enough enter entire environment environmental especially establish even evening event
ever every everybody everyone everything evidence exactly example executive exist expect
experience expert explain eye face fact factor fail fall family far fast father fear federal
feel feeling few field fight figure fill film final finally financial find fine finger finish
fire firm first fish five floor fly focus follow food foot for force foreign forget form former
forward four free friend from front full fund future game garden gas general generation get
girl give glass go goal good government great green ground group grow growth guess gun guy
hair half hand hang happen happy hard have he head health hear heart heat heavy help her here
herself high him himself his history hit hold home hope hospital hot hotel hour house how
however huge human hundred husband idea identify if image imagine impact important improve in
include including increase indeed indicate individual industry information inside instead
institution interest interesting international interview into investment involve issue it item
its itself job join just keep key kid kill kind kitchen knowledge land language large last late
later laugh law lawyer lay lead leader learn least leave left leg legal less let letter level
lie life light like likely line list listen little live local long look lose loss lot love low
machine magazine main maintain major make man manage management manager many market marriage
material matter may maybe me mean measure media medical meet meeting member memory mention
message method middle might military million mind minute miss mission model modern moment money
month more morning most mother move movement movie much music must my myself name nation
national natural nature near nearly necessary need network never new news newspaper next nice
night no none nor north not note nothing notice now number occur of off offer office officer
official often oh oil ok old on once one only onto open operation opportunity option or order
organization other others our out outside over own owner page pain painting paper parent part
participant particular particularly partner party pass past patient pattern pay peace people
per perform performance perhaps period person personal phone physical pick picture piece place
plan plant play player point police policy political politics poor popular population position
positive possible power practice prepare present president pressure pretty prevent price
private probably problem process produce product production professional professor program
project property protect prove provide public pull purpose push put quality question quickly
quite race radio raise range rate rather reach read ready real reality realize really reason
receive recent recently recognize record red reduce reflect region relate relationship
religious remain remember remove report represent Republican require research resource respond
response responsibility rest result return reveal rich right rise risk road rock role room rule
run safe same save say scene school science scientist score sea season seat second section
security see seek seem sell send senior sense series serious serve service set seven several
sex sexual shake share she shoot short should shoulder show side sign significant similar
simple simply since sing single sister sit site situation six size skill skin small smile so
social society soldier some somebody someone something sometimes son song soon sort sound
source south southern space speak special specific speech spend sport spring staff stage stand
standard star start state statement station stay step still stock stop store story strategy
street strong structure student study stuff style subject success successful such suddenly
suffer suggest summer support sure surface system table take talk task tax teach teacher team
technology television tell ten tend term test than thank that the their them themselves then
theory there these they thing think third this those though thought thousand threat three
through throughout throw thus time to today together tonight too top total tough toward town
trade traditional training travel treat treatment tree trial trip trouble true truth try turn
type under understand unit until up upon us use usually value various very victim view violence
visit voice vote wait walk wall want war watch water way we weapon wear week weight well west
western what whatever when where whether which while white who whole whom whose why wide wife
will win wind window wish with within without woman wonder word work worker world worry would
write writer wrong yard yeah year yes yet you young your yourself
office document document sheet spreadsheet workbook slide presentation paragraph heading table
cell row column formula chart pivot sparkline template letter report resume invoice meeting
minutes project brief page margin header footer footnote endnote bookmark hyperlink comment
revision track change style font color colour bold italic underline strike highlight
alignment indent spacing list bullet number roman decimal alpha merge split sort filter
validation conditional format currency percent percentage date time today now year month day
hour minute second weekday week end month network workdays lookup index match search find
replace text value logical math statistical financial average median mode standard deviation
variance percentile quartile rank large small correlation slope intercept forecast trend
trendline marker legend axis label series data point chart type pie doughnut scatter bubble
radar surface combo secondary primary title trendline error bar print preview area page break
gridline heading row column width height freeze pane split view name range go to dialog
navigation keyboard shortcut save close reopen export import file folder workspace profile
account role audit backup restore recover security encryption password recovery key share
transfer search notification settings command palette notification task background
`

const WORDS = new Set<string>();

function addWords(source: string) {
  for (const word of source.split(/\s+/)) {
    const clean = word.trim().toLowerCase();
    if (clean) WORDS.add(clean);
  }
}

addWords(BASE_WORDS);

addWords(
  "don't didn't doesn't isn't aren't wasn't weren't won't wouldn't can't couldn't shouldn't " +
    "hasn't haven't hadn't mustn't needn't it's that's there's here's what's who's let's i'm i've " +
    "i'll i'd you're you've you'll you'd we're we've we'll we'd they're they've they'll they'd " +
    "he's she's we've could've should've would've ain't won't",
);

addWords(
  'quick fox brown lazy jump jumps jumped jumping over under around into onto through between ' +
    'above below inside outside beside behind beside near far away back forth up down left right ' +
    'always never often sometimes rarely usually again once twice here there everywhere nowhere ' +
    'someone anyone everyone nobody somebody anybody everybody nothing anything everything ' +
    'something everything one two three four five six seven eight nine ten eleven twelve twenty ' +
    'thirty forty fifty sixty seventy eighty ninety hundred thousand million billion first second ' +
    'third fourth fifth sixth seventh eighth ninth tenth next last previous following other another ' +
    'same different similar equal various several many much more most less least enough few little ' +
    'whole part half quarter double triple single multiple million billion percent percentage ' +
    'add added adding adds remove removed removing removes delete deleted deleting deletes save saved ' +
    'saving saves open opened opening opens close closed closing closes edit edited editing edits ' +
    'create created creating creates update updated updating updates view viewed viewing views select ' +
    'selected selecting selects choose chose chosen choosing click clicked clicking clicks type typed ' +
    'typing types press pressed pressing presses enter entered entering drag dragged dragging drop ' +
    'dropped move moved moving moves copy copied copying copies paste pasted pasting pastes cut ' +
    'cutting cuts undo redo search searched searching searches find found finding finds replace ' +
    'replaced replacing replaces insert inserted inserting inserts format formatted formatting ' +
    'align aligned alignment indent spacing font fonts size sized color colours bold italic ' +
    'underline strike highlight header headers footer footers margin margins page pages section ' +
    'sections paragraph paragraphs line lines word words character characters sentence sentences ' +
    'title titles label labels field fields value values number numbers date dates time times ' +
    'table tables row rows column columns cell cells formula formulas function functions chart ' +
    'charts data sheet sheets workbook workbooks file files folder folders document documents ' +
    'template templates style styles comment comments reply replies resolve resolved delete ' +
    'track tracked change changes revision revisions accept accepted reject rejected print printed ' +
    'printing export exported exporting import imported importing upload uploaded download downloaded ' +
    'share shared sharing send sent sending receive received receiving start started starting ' +
    'stop stopped stopping finish finished finishing complete completed completing continue ' +
    'continued continuing begin began beginning end ended ending open closed close create ' +
    'design designed designing build built building test tested testing check checked checking ' +
    'review reviewed reviewing approve approved approving confirm confirmed confirming cancel ' +
    'cancelled cancelling retry retried retrying error errors warning warnings message messages ' +
    'notice notices status success successful fail failed failing failure pass passed passing ' +
    'north south east west northern southern eastern western central local global international ' +
    'national regional public private personal professional official formal informal simple ' +
    'complex advanced basic standard custom default general special specific unique common ' +
    'original new old young modern classic current recent future past present previous next ' +
    'strong weak high low long short wide narrow deep shallow heavy light hot cold warm cool ' +
    'bright dark clean dirty fresh dry wet hard soft smooth rough sharp dull quiet loud fast slow ' +
    'early late soon later now then today tomorrow yesterday morning afternoon evening night week ' +
    'weeks month months year years hour hours minute minutes second seconds weekend weekday ' +
    'always never ever sometimes usually often rarely seldom almost nearly quite rather very too ' +
    'enough just only even also too still yet already soon now here there where when while until ' +
    'because since although though unless whether if else then therefore however moreover ' +
    'however furthermore nevertheless meanwhile otherwise instead besides indeed perhaps maybe ' +
    'probably possibly certainly surely definitely exactly actually really truly simply clearly ' +
    'quickly slowly easily hardly nearly closely directly immediately finally recently currently ' +
    'carefully properly quickly quickly safely easily freely openly fully partly mostly completely ' +
    'totally entirely exactly precisely roughly approximately nearly about around',
);

const THESAURUS: Record<string, string[]> = {
  good: ['fine', 'excellent', 'sound', 'strong', 'useful'],
  bad: ['poor', 'weak', 'harmful', 'faulty'],
  big: ['large', 'great', 'major', 'vast'],
  small: ['little', 'minor', 'tiny', 'compact'],
  happy: ['glad', 'pleased', 'cheerful', 'content'],
  sad: ['unhappy', 'sorrowful', 'downcast'],
  fast: ['quick', 'rapid', 'swift', 'speedy'],
  slow: ['gradual', 'sluggish', 'unhurried'],
  important: ['significant', 'key', 'major', 'essential'],
  help: ['assist', 'support', 'aid', 'guide'],
  show: ['display', 'present', 'reveal', 'indicate'],
  make: ['create', 'build', 'produce', 'form'],
  start: ['begin', 'commence', 'open', 'launch'],
  end: ['finish', 'conclude', 'close', 'complete'],
  change: ['alter', 'modify', 'adjust', 'revise'],
  idea: ['concept', 'notion', 'thought', 'plan'],
  problem: ['issue', 'difficulty', 'challenge', 'trouble'],
  solution: ['answer', 'remedy', 'resolution'],
  beautiful: ['lovely', 'attractive', 'elegant', 'fine'],
  difficult: ['hard', 'challenging', 'complex', 'tough'],
  easy: ['simple', 'straightforward', 'effortless'],
  many: ['numerous', 'several', 'countless', 'multiple'],
  few: ['several', 'sparse', 'limited'],
  clear: ['plain', 'evident', 'obvious', 'distinct'],
  use: ['apply', 'employ', 'utilize', 'operate'],
  build: ['construct', 'create', 'assemble', 'develop'],
  find: ['locate', 'discover', 'identify', 'detect'],
  think: ['consider', 'believe', 'reflect', 'suppose'],
  write: ['compose', 'draft', 'record', 'pen'],
  read: ['review', 'study', 'examine', 'inspect'],
  save: ['store', 'keep', 'preserve', 'retain'],
  open: ['unlock', 'begin', 'access', 'launch'],
  close: ['shut', 'end', 'finish', 'conclude'],
  report: ['account', 'summary', 'statement', 'record'],
  team: ['group', 'crew', 'unit', 'staff'],
  plan: ['schedule', 'strategy', 'design', 'outline'],
  result: ['outcome', 'effect', 'conclusion', 'product'],
  question: ['query', 'inquiry', 'issue'],
  answer: ['reply', 'response', 'solution'],
  increase: ['grow', 'raise', 'expand', 'rise'],
  decrease: ['lower', 'reduce', 'drop', 'decline'],
  correct: ['right', 'accurate', 'proper', 'exact'],
  wrong: ['incorrect', 'mistaken', 'false', 'faulty'],
};

export const BASE_DICTIONARY: ReadonlySet<string> = WORDS;

export function thesaurusLookup(word: string): string[] {
  return [...(THESAURUS[word.trim().toLowerCase()] || [])];
}

export function thesaurusWords(): string[] {
  return Object.keys(THESAURUS).sort();
}

export const AUTOCORRECT_DEFAULTS: ReadonlyArray<[string, string]> = [
  ['teh', 'the'],
  ['adn', 'and'],
  ['recieve', 'receive'],
  ['seperate', 'separate'],
  ['occured', 'occurred'],
  ['definately', 'definitely'],
  ['wich', 'which'],
  ['thier', 'their'],
  ['becuase', 'because'],
  ['accomodate', 'accommodate'],
  ['untill', 'until'],
  ['succesful', 'successful'],
  ['tommorow', 'tomorrow'],
  ['wierd', 'weird'],
  ['enviroment', 'environment'],
  ['goverment', 'government'],
  ['neccessary', 'necessary'],
];
