// Which 3D picture belongs to an item name. First match wins, so special kinds come before the plain product.
import { findGroup } from './synonyms'
import colors from './iconColors.json'

const RULES: [RegExp, string][] = [
  // onions
  [/spring onion|lauchzwiebel|frühlingszwiebel|leek|lauch/, 'spring_onion'], [/shallot|small onion|sambar onion|chinna vengayam|schalotte/, 'shallot'],
  [/red onion|rote zwiebel/, 'onion_red'], [/white onion|weiße zwiebel/, 'onion_white'], [/big onion|gemüsezwiebel/, 'onion_big'], [/onion|zwiebel|vengayam/, 'onion'],
  // things made from other things
  [/appalam|papad|pappad/, 'appalam'],
  [/idli batter|idly|\bidlis?$|dosa batter|\bbatter/, 'idli'], [/tamarind|puli|imli/, 'tamarind'], [/rice flour|corn ?flour|starch|stärke/, 'rice_flour'],
  [/garlic pickle|pickle|achar|chutney|relish|jam\b|marmelade|konfitüre/, 'pickle'], [/peanut butter|erdnussbutter/, 'honey'],
  [/coconut|kokos|thengai/, 'coconut'], [/passata|passiert|tomato sauce|ketchup|tomatenmark/, 'passata'],
  [/sweet potato|süßkartoffel/, 'sweet_potato'],
  // powders and spices
  [/turmeric|kurkuma|haldi|manjal/, 'turmeric'], [/chilli powder|chili powder|chilipulver|paprika powder/, 'chilli_powder'], [/coriander powder|dhania powder/, 'coriander_powder'],
  [/sambar/, 'sambar'], [/rasam/, 'rasam'], [/masala|curry powder|cinnamon|zimt/, 'garam'], [/asafoetida|hing|perungayam/, 'hing'], [/mustard|senfkörner|senfsaat|kadugu/, 'mustard'],
  [/cumin|jeera|kreuzkümmel|seeragam|fennel/, 'cumin'], [/black pepper|pfeffer|milagu/, 'pepper_black'], [/fenugreek|methi|vendhayam/, 'fenugreek'],
  // pulses
  [/toor|arhar|thuvaram|pigeon|lentil|linsen/, 'toor'], [/black urad|whole black/, 'urad_black'], [/urad|urid|ulundhu/, 'urad'], [/green moong|moong whole|whole moong|green gram/, 'moong_green'], [/moong|mung|paasi/, 'moong'],
  [/kala chana|black chickpea/, 'chickpeas_black'], [/chickpea|kabuli|kichererbse|chole|kondakadalai/, 'chickpeas'], [/chana|gram dal|kadalai/, 'chana'], [/\bdal\b|paruppu|beans|bohnen/, 'toor'],
  // rice, flour, flakes
  [/basmati/, 'rice_basmati'], [/idli rice|idli arisi/, 'rice_idli'], [/idli rava|rava|sooji|suji|semolina|grieß/, 'rava'], [/poha|aval|puffed/, 'poha'], [/\brice\b|reis\b|arisi|chawal/, 'rice_ponni'],
  [/oats|haferflocken|müsli|muesli|cereal|cornflakes/, 'oats'], [/atta|godhumai/, 'atta'], [/flour|mehl/, 'flour'],
  // vegetables, herbs, fruit
  [/cherry tomato|vine tomato|kirschtomate|rispentomate/, 'tomato_cherry'], [/tomato|tomate|thakkali/, 'tomato'], [/potato|kartoffel|aloo/, 'potato'], [/curry lea|karuveppilai/, 'curry_leaves'],
  [/coriander|koriander|kothamalli|parsley|petersilie|mint\b|minze|basil/, 'coriander'], [/drumstick|murungakkai|moringa/, 'drumstick'], [/okra|bhindi|vendakkai|lady.?s finger/, 'okra'],
  [/yellow pepper/, 'pepper_yellow'], [/green pepper/, 'pepper_green'], [/\bchill?i|peperoni|milagai/, 'chilli'], [/pepper|paprika|capsicum/, 'pepper_red'],
  [/garlic|knoblauch|poondu/, 'garlic'], [/ginger|ingwer|inji/, 'ginger'], [/carrot|möhre|karotte/, 'carrot'], [/cucumber|gurke/, 'cucumber'], [/brinjal|aubergine|eggplant|kathirikai/, 'brinjal'],
  [/spinach|spinat|palak|keerai|salad|salat|lettuce|cabbage|kohl|broccoli/, 'spinach'], [/mushroom|champignon|pilz/, 'mushroom'],
  [/green apple|granny|apfel grün/, 'apple_green'], [/apple juice|juice|saft/, 'juice'], [/apple|apfel|äpfel/, 'apple'], [/banana|banane|plantain/, 'banana'], [/\blimes?\b|limette/, 'lime'], [/lemon|zitrone/, 'lemon'],
  [/orange|mandarin|clementin/, 'orange'], [/grape|traube/, 'grapes'], [/strawberr|erdbeer|berr(y|ies)|beeren/, 'strawberry'], [/mango/, 'mango'],
  // dairy and fridge
  [/ghee|clarified/, 'ghee'], [/butter/, 'butter'], [/mozzarella|feta/, 'cheese_white'], [/paneer|tofu/, 'paneer'], [/sour cream|fraiche|cream|sahne|schmand/, 'cream'], [/yogh?urt|joghurt|curd|quark|thayir|dahi/, 'yogurt'],
  [/cheese|käse|gouda|emmentaler|cheddar/, 'cheese'], [/milk|milch|paal|doodh/, 'milk'], [/egg|eier|muttai/, 'eggs'],
  // pantry
  [/sesame|gingelly|nallennai/, 'oil_sesame'], [/\boil\b|\böl\b|öl$|ennai|vinegar|essig/, 'oil_sunflower'], [/jaggery|vellam|gur\b/, 'jaggery'], [/honey|honig/, 'honey'],
  [/brown sugar|rohrzucker/, 'sugar_brown'], [/sugar|zucker|sakkarai/, 'sugar'], [/salt|salz|uppu/, 'salt'], [/wholegrain|rye|vollkornbrot|roggen/, 'bread_dark'], [/bread|brot|toast|brötchen|roll\b/, 'bread'],
  [/spaghetti|noodle|nudel|vermicelli|semiya|maggi/, 'spaghetti'], [/pasta|penne|fusilli/, 'pasta'], [/coffee|kaffee|espresso|kaapi/, 'coffee'], [/green tea|grüner tee|peppermint|chamomile|kamille/, 'tea_green'], [/\btea\b|\btee\b|chai|tee$/, 'tea'],
  [/chocolate|schoko/, 'chocolate'], [/biscuit|cookie|keks|snack|murukku|cracker/, 'biscuits'], [/water|wasser/, 'water'],
  // household
  [/toilet|toiletten|klopapier/, 'toilet_paper'], [/kitchen roll|küchenrolle|küchentuch|tissue/, 'kitchen_roll'], [/colou?r detergent/, 'detergent_color'], [/dish|spülmittel/, 'dish_soap'], [/detergent|waschmittel|softener|cleaner|reiniger/, 'detergent'],
  [/bin bag|müllbeutel|garbage|trash/, 'bin_bag'], [/tooth|zahn/, 'toothpaste'], [/shampoo|shower|dusch|conditioner/, 'shampoo'], [/soap|seife|lotion/, 'hand_soap'],
]

export function iconFor(name: string): string {
  const n = name.toLowerCase()
  const hit = (t: string) => RULES.find(([r]) => r.test(t))?.[1]
  const group = findGroup(name)
  return hit(n) ?? (group && hit(group.en.join(' '))) ?? 'bag'
}
export const iconUrl = (key: string) => `${import.meta.env.BASE_URL}icons/${key}.webp`
export const iconColors = (key: string): string[] => (colors as Record<string, string[]>)[key] ?? ['#ff5a2a', '#ffc04d', '#ffffff']
