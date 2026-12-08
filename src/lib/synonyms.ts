// English, German, Tamil and Hindi names for common groceries.
// The first entry is what we send to Indian shops, the first German one to German shops.
import { family } from './variants'

interface Group { en: string[]; de: string[]; other: string[] }
const g = (en: string, de: string, other = ''): Group => ({
  en: en.split(','), de: de.split(',').filter(Boolean), other: other.split(',').filter(Boolean),
})
export const GROUPS: Group[] = [
  g('toor dal,pigeon peas,arhar dal', '', 'thuvaram paruppu,tuvar dal,arhar'),
  g('urad dal,urid dal', '', 'ulundhu,ulutham paruppu'),
  g('moong dal', '', 'paasi paruppu'),
  g('chana dal', '', 'kadalai paruppu'),
  g('chickpeas,kabuli chana', 'kichererbsen', 'kondakadalai,chole'),
  g('idli rice', '', 'idli arisi'),
  g('ponni rice', '', 'ponni arisi'),
  g('basmati rice', 'basmatireis', 'basmati arisi'),
  g('rice', 'reis', 'arisi,chawal'),
  g('wheat flour,atta', 'weizenmehl,mehl', 'godhumai maavu'),
  g('onion,onions', 'zwiebeln,zwiebel', 'vengayam,pyaz'),
  g('shallots,small onion', 'schalotten', 'chinna vengayam,sambar onion'),
  g('tomato,tomatoes', 'tomaten,tomate', 'thakkali,tamatar'),
  g('potato,potatoes', 'kartoffeln,speisekartoffeln', 'urulaikizhangu,aloo'),
  g('garlic', 'knoblauch', 'poondu,lahsun'),
  g('ginger', 'ingwer', 'inji,adrak'),
  g('green chilli,chilli', 'chili,peperoni', 'pachai milagai,hari mirch'),
  g('coriander leaves,coriander', 'koriander', 'kothamalli,dhaniya'),
  g('curry leaves', 'curryblätter', 'karuveppilai,kadi patta'),
  g('tamarind', 'tamarinde', 'puli,imli'),
  g('mustard seeds', 'senfsaat,senfkörner', 'kadugu,rai'),
  g('cumin,jeera', 'kreuzkümmel', 'seeragam'),
  g('turmeric', 'kurkuma', 'manjal,haldi'),
  g('milk', 'milch,vollmilch', 'paal,doodh'),
  g('curd,yogurt', 'joghurt', 'thayir,dahi'),
  g('butter', 'butter', 'vennai,makhan'),
  g('eggs,egg', 'eier', 'muttai,anda'),
  g('banana,bananas', 'bananen', 'vazhaipazham,kela'),
  g('sugar', 'zucker', 'sakkarai,cheeni'),
  g('salt', 'salz', 'uppu,namak'),
  g('sunflower oil', 'sonnenblumenöl', 'sooriyakanthi ennai'),
  g('coconut', 'kokosnuss', 'thengai,nariyal'),
  g('apples,apple', 'äpfel,apfel,tafeläpfel'),
  g('carrots,carrot', 'möhren,karotten'),
  g('cucumber', 'gurken,gurke,salatgurke'),
  g('peppers', 'paprika'),
  g('lemons,lemon', 'zitronen,zitrone'),
  g('cheese', 'käse,gouda,emmentaler'),
  g('cream', 'schlagsahne,sahne'),
  g('bread', 'brot'),
  g('pasta', 'nudeln,spaghetti,pasta'),
  g('passata', 'passata,passierte tomaten'),
  g('oats', 'haferflocken'),
  g('coffee', 'kaffee'),
  g('tea', 'tee'),
  g('toilet paper', 'toilettenpapier'),
  g('kitchen roll', 'küchenrolle,küchentücher'),
  g('dish soap', 'spülmittel,geschirrspülmittel'),
  g('detergent', 'waschmittel,vollwaschmittel'),
  g('bin bags', 'müllbeutel'),
  g('toothpaste', 'zahnpasta,zahncreme'),
  g('shampoo', 'shampoo'),
  g('hand soap', 'handseife,flüssigseife'),
]
const clean = (s: string) => ` ${s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `

/** Only a whole name counts: "rice flour" is not "rice". */
export function findGroup(q: string): Group | undefined {
  const t = clean(q)
  return GROUPS.find(group => [...group.en, ...group.de, ...group.other].some(w => t === ` ${w} `))
}
/** All names to look for in a product title */
export function namesFor(q: string): string[] {
  const group = findGroup(q)
  return group ? [...new Set([q.toLowerCase(), ...group.en, ...group.de, ...group.other])] : [q.toLowerCase()]
}
export function queryFor(q: string, section: 'indian' | 'german'): string {
  const fam = family(q)
  if (fam?.kind && section === 'german') return fam.kind.own?.[0] ?? `${fam.kind.has![0]} ${queryFor(fam.base, section)}`
  const group = findGroup(q)
  if (!group) return q.trim()
  return section === 'german' ? group.de[0] ?? group.en[0] : group.en[0]
}
/** Does the title mention the item? German compounds count: "Speisezwiebeln" matches "zwiebeln". */
export function mentions(title: string, q: string): boolean {
  const t = clean(title)
  return namesFor(q).some(name => {
    const words = clean(name).trim().split(' ')
    return words.every(w => (w.length >= 5 ? t.includes(w) : t.includes(` ${w} `)))
  })
}
