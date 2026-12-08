// One entry per product in the master list; its kinds appear after you pick it.
// A kind is a normal item of its own ("Red onions"), so prices, favourites and sharing just work.
//   has: the title must be the base product AND contain one of these
//   own: the title is recognised by these names instead (all words of one name)
export interface Variant { label: string; name: string; has?: string[]; own?: string[]; not?: string[] }

const list = (s?: string) => s?.split(',')
const has = (label: string, name: string, words: string, not?: string): Variant => ({ label, name, has: list(words), not: list(not) })
const own = (label: string, name: string, words: string, not?: string): Variant => ({ label, name, own: list(words), not: list(not) })
const bio = (base: string) => has('Organic', `Organic ${base}`, 'bio,organic')

export const VARIANTS: Record<string, Variant[]> = {
  // German shops
  'Onions': [has('Red', 'Red onions', 'rot,rote,red'), has('White', 'White onions', 'weiß,weiss,weiße,white'),
    has('Yellow', 'Yellow onions', 'gelb,gelbe,yellow,braun,speisezwiebel', 'rot,rote,red,weiß,weiße,white'),
    own('Big', 'Big onions', 'gemüsezwiebel,gemüsezwiebeln,big onion,jumbo onion'), own('Shallots', 'Shallots', 'schalotten,schalotte,shallots,shallot'),
    own('Spring', 'Spring onions', 'lauchzwiebeln,frühlingszwiebeln,spring onion,spring onions')],
  'Tomatoes': [own('Cherry', 'Cherry tomatoes', 'cherrytomaten,kirschtomaten,cherry rispentomaten,cherry tomaten,cherry tomatoes'),
    own('Vine', 'Vine tomatoes', 'rispentomaten,vine tomatoes'), own('Roma', 'Roma tomatoes', 'romatomaten,roma tomaten,eiertomaten'),
    own('Big', 'Beef tomatoes', 'fleischtomaten,beef tomatoes'), bio('tomatoes')],
  'Potatoes': [has('Waxy', 'Waxy potatoes', 'festkochend', 'vorwiegend,mehlig'), has('Medium', 'Medium waxy potatoes', 'vorwiegend'),
    has('Floury', 'Floury potatoes', 'mehlig,mehligkochend'), own('Sweet', 'Sweet potatoes', 'süßkartoffel,süßkartoffeln,sweet potato,sweet potatoes'), bio('potatoes')],
  'Bananas': [own('Cooking', 'Cooking bananas', 'kochbananen,kochbanane,plantain'), bio('bananas')],
  'Apples': [own('Gala', 'Gala apples', 'gala'), own('Braeburn', 'Braeburn apples', 'braeburn'), own('Elstar', 'Elstar apples', 'elstar'),
    own('Jonagold', 'Jonagold apples', 'jonagold'), own('Pink Lady', 'Pink Lady apples', 'pink lady'), own('Granny Smith', 'Granny Smith apples', 'granny smith')],
  'Carrots': [has('Bunch', 'Bunch carrots', 'bund'), bio('carrots')],
  'Garlic': [bio('garlic')],
  'Ginger': [bio('ginger')],
  'Cucumber': [own('Mini', 'Mini cucumbers', 'snackgurken,minigurken,mini gurken'), bio('cucumber')],
  'Peppers': [has('Red', 'Red peppers', 'rot,rote,red'), has('Yellow', 'Yellow peppers', 'gelb,gelbe,yellow'), has('Green', 'Green peppers', 'grün,grüne,green'),
    has('Mixed', 'Mixed peppers', 'mix,bunt'), own('Pointed', 'Pointed peppers', 'spitzpaprika'), bio('peppers')],
  'Lemons': [own('Limes', 'Limes', 'limetten,limette,limes'), bio('lemons')],
  'Milk': [has('Full fat', 'Full fat milk', 'vollmilch,3 5,3 8'), has('Low fat', 'Low fat milk', '1 5,fettarm'),
    has('Lactose free', 'Lactose free milk', 'laktosefrei,lactose'), own('UHT', 'UHT milk', 'h milch,h vollmilch,haltbare milch'), bio('milk')],
  'Yogurt': [has('Natural', 'Natural yogurt', 'natur'), has('Greek', 'Greek yogurt', 'griechisch,greek'), has('Low fat', 'Low fat yogurt', '1 5,fettarm'),
    has('Lactose free', 'Lactose free yogurt', 'laktosefrei,lactose'), bio('yogurt')],
  'Eggs': [has('Free range', 'Free range eggs', 'freiland'), has('Barn', 'Barn eggs', 'bodenhaltung'), bio('eggs')],
  'Butter': [has('Salted', 'Salted butter', 'gesalzen,salted', 'ungesalzen,unsalted'), has('Lactose free', 'Lactose free butter', 'laktosefrei,lactose'), bio('butter')],
  'Cheese': [own('Gouda', 'Gouda', 'gouda'), own('Emmentaler', 'Emmentaler', 'emmentaler'), own('Mozzarella', 'Mozzarella', 'mozzarella'),
    own('Feta', 'Feta', 'feta,hirtenkäse'), own('Cheddar', 'Cheddar', 'cheddar'), own('Grated', 'Grated cheese', 'reibekäse,gerieben,streukäse')],
  'Cream': [own('Whipping', 'Whipping cream', 'schlagsahne,schlagrahm'), own('Cooking', 'Cooking cream', 'kochsahne,kochcreme'),
    own('Sour', 'Sour cream', 'saure sahne,schmand,sour cream'), own('Crème fraîche', 'Creme fraiche', 'crème fraîche,creme fraiche')],
  'Sugar': [has('Brown', 'Brown sugar', 'braun,brauner,rohrzucker,brown'), own('Icing', 'Icing sugar', 'puderzucker')],
  'Bread': [own('Toast', 'Toast bread', 'toast,toastbrot,buttertoast,sandwichtoast'), own('Wholegrain', 'Wholegrain bread', 'vollkornbrot'),
    own('Rye', 'Rye bread', 'roggenbrot,roggenmischbrot'), own('Rolls', 'Bread rolls', 'brötchen')],
  'Salt': [has('Iodised', 'Iodised salt', 'jod'), own('Sea', 'Sea salt', 'meersalz')],
  'Wheat flour': [own('Type 405', 'Flour type 405', 'mehl 405'), own('Type 550', 'Flour type 550', 'mehl 550'), own('Wholewheat', 'Wholewheat flour', 'vollkornmehl,weizenvollkornmehl')],
  'Pasta': [own('Spaghetti', 'Spaghetti', 'spaghetti'), own('Penne', 'Penne', 'penne'), own('Fusilli', 'Fusilli', 'fusilli'), has('Wholewheat', 'Wholewheat pasta', 'vollkorn')],
  'Oats': [has('Fine', 'Fine oats', 'zart,zarte'), has('Coarse', 'Coarse oats', 'kernig,kernige')],
  'Coffee': [own('Beans', 'Coffee beans', 'kaffeebohnen,ganze bohne,ganze bohnen'), has('Ground', 'Ground coffee', 'gemahlen'),
    own('Capsules', 'Coffee capsules', 'kaffeekapseln,kapseln'), own('Pads', 'Coffee pads', 'kaffeepads'), own('Instant', 'Instant coffee', 'instantkaffee,instant kaffee,löslicher kaffee')],
  'Tea': [own('Black', 'Black tea', 'schwarztee,schwarzer tee'), own('Green', 'Green tea', 'grüntee,grüner tee'),
    own('Peppermint', 'Peppermint tea', 'pfefferminztee,minztee'), own('Chamomile', 'Chamomile tea', 'kamillentee')],
  'Toilet paper': [has('3 ply', 'Toilet paper 3 ply', '3 lagig'), has('4 ply', 'Toilet paper 4 ply', '4 lagig'), has('Recycled', 'Recycled toilet paper', 'recycling')],
  'Detergent': [has('Liquid', 'Liquid detergent', 'flüssig'), has('Powder', 'Powder detergent', 'pulver'), own('Colour', 'Colour detergent', 'colorwaschmittel,color waschmittel')],
  // Indian shops
  'Toor dal': [has('Plain', 'Plain toor dal', 'plain,unpolished,desi', 'oily'), has('Oily', 'Oily toor dal', 'oily')],
  'Urad dal': [own('Whole white', 'Whole urad', 'urad gota,urad whole white,whole urad'), has('Split', 'Split urad dal', 'split,chilka'), own('Black', 'Black urad', 'urad black,black urad')],
  'Moong dal': [has('Split yellow', 'Yellow moong dal', 'yellow,washed'), own('Whole green', 'Green moong', 'moong whole,green moong,whole moong')],
  'Chickpeas': [own('White', 'Kabuli chana', 'kabuli chana,white chickpeas'), own('Black', 'Kala chana', 'kala chana,black chickpeas')],
  'Ponni rice': [has('Boiled', 'Boiled ponni rice', 'boiled', 'raw'), has('Raw', 'Raw ponni rice', 'raw')],
  'Basmati rice': [has('Brown', 'Brown basmati rice', 'brown'), has('Sella', 'Sella basmati rice', 'sella,golden')],
  'Atta': [has('Chakki', 'Chakki atta', 'chakki'), has('Multigrain', 'Multigrain atta', 'multigrain')],
  'Rava': [own('Sooji', 'Sooji', 'sooji,suji,semolina'), own('Idli rava', 'Idli rava', 'idli rava')],
  'Poha': [has('Thick', 'Thick poha', 'thick'), has('Thin', 'Thin poha', 'thin'), has('Red', 'Red poha', 'red')],
  'Cumin': [own('Whole', 'Cumin seeds', 'cumin seeds,jeera whole,cumin whole'), own('Powder', 'Cumin powder', 'cumin powder,jeera powder')],
  'Chilli powder': [has('Kashmiri', 'Kashmiri chilli powder', 'kashmiri'), has('Extra hot', 'Extra hot chilli powder', 'extra hot')],
  'Black pepper': [own('Whole', 'Whole black pepper', 'black pepper whole,whole black pepper'), own('Powder', 'Black pepper powder', 'black pepper powder')],
  'Sesame oil': [own('Gingelly', 'Gingelly oil', 'gingelly oil')],
  'Ghee': [has('Cow', 'Cow ghee', 'cow'), has('Buffalo', 'Buffalo ghee', 'buffalo')],
  'Tamarind': [has('Seedless', 'Seedless tamarind', 'seedless'), own('Paste', 'Tamarind paste', 'tamarind paste,tamarind concentrate')],
  'Jaggery': [has('Block', 'Block jaggery', 'block,cube'), has('Powder', 'Jaggery powder', 'powder')],
  'Pickle': [has('Mango', 'Mango pickle', 'mango'), has('Lime', 'Lime pickle', 'lime,lemon'), has('Mixed', 'Mixed pickle', 'mixed'), has('Garlic', 'Garlic pickle', 'garlic')],
  'Appalam': [has('Plain', 'Plain appalam', 'plain'), has('Pepper', 'Pepper appalam', 'pepper')],
}

// "red onion" and "Red onions" are the same thing
const key = (s: string) => s.toLowerCase().trim().split(/\s+/).map(w => w.replace(/(es|s)$/, '')).join(' ')

/** The product family of an item name: its base, its kinds, and the kind itself if it is one. */
export function family(name: string): { base: string; kinds: Variant[]; kind?: Variant } | undefined {
  const k = key(name)
  for (const [base, kinds] of Object.entries(VARIANTS)) {
    if (key(base) === k) return { base, kinds }
    const kind = kinds.find(v => key(v.name) === k)
    if (kind) return { base, kinds, kind }
  }
}
