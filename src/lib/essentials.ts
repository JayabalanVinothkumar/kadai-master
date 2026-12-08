import type { Section, Unit } from './types'

export type Essential = [name: string, qty: number, unit: Unit]
const pack = (names: string): Essential[] => names.split(',').map(n => [n, 1, 'pc'])
const weigh = (kg: number, names: string): Essential[] => names.split(',').map(n => [n, kg, 'kg'])

export const ESSENTIALS: Record<Section, [string, Essential[]][]> = {
  indian: [
    ['Dals and pulses', [['Toor dal', 1, 'kg'], ['Urad dal', 1, 'kg'], ['Moong dal', 1, 'kg'], ['Chana dal', 0.5, 'kg'], ['Chickpeas', 1, 'kg']]],
    ['Rice and flour', [['Ponni rice', 5, 'kg'], ['Idli rice', 5, 'kg'], ['Basmati rice', 5, 'kg'], ['Atta', 5, 'kg'], ['Rava', 1, 'kg'], ['Rice flour', 1, 'kg'], ['Poha', 0.5, 'kg']]],
    ['Spices', [...weigh(0.2, 'Mustard seeds,Cumin,Turmeric powder,Chilli powder,Coriander powder,Sambar powder'), ...weigh(0.1, 'Rasam powder,Garam masala,Black pepper,Fenugreek,Asafoetida')]],
    ['Kitchen', [['Sesame oil', 1, 'l'], ...weigh(0.5, 'Ghee,Tamarind,Jaggery'), ...pack('Pickle,Appalam,Coconut')]],
    ['Fresh', pack('Curry leaves,Small onion,Drumstick,Okra,Green chilli,Idli batter')],
  ],
  german: [
    ['Fruit and vegetables', [['Onions', 2, 'kg'], ['Tomatoes', 1, 'kg'], ['Potatoes', 2, 'kg'], ['Bananas', 1, 'kg'], ['Apples', 1, 'kg'], ['Carrots', 1, 'kg'], ...pack('Garlic,Ginger,Coriander,Cucumber,Peppers,Lemons')]],
    ['Dairy and eggs', [['Milk', 2, 'l'], ['Yogurt', 1, 'kg'], ...pack('Eggs,Butter,Cheese,Cream')]],
    ['Staples', [['Sugar', 1, 'kg'], ['Sunflower oil', 1, 'l'], ...pack('Bread,Salt,Wheat flour,Pasta,Passata,Oats,Coffee,Tea')]],
    ['Household', pack('Toilet paper,Kitchen roll,Dish soap,Detergent,Bin bags,Toothpaste,Shampoo,Hand soap')],
  ],
}
