export const SITE = {
  name: 'MaxiSells',
  whatsapp: '541163616346',
  whatsappLabel: '+54 11 6361-6346',
  email: 'maximilianoarielarce@hotmail.com',
  instagram: 'https://instagram.com/maxisells',
};

export function whatsappLink(text: string) {
  return `https://wa.me/${SITE.whatsapp}?text=${encodeURIComponent(text)}`;
}

export const PROVINCIAS = [
  'Ciudad Autónoma de Buenos Aires', 'Buenos Aires', 'Catamarca', 'Chaco', 'Chubut', 'Córdoba', 'Corrientes',
  'Entre Ríos', 'Formosa', 'Jujuy', 'La Pampa', 'La Rioja', 'Mendoza', 'Misiones', 'Neuquén', 'Río Negro',
  'Salta', 'San Juan', 'San Luis', 'Santa Cruz', 'Santa Fe', 'Santiago del Estero', 'Tierra del Fuego', 'Tucumán',
];

// Garantía oficial de la marca: 12 meses en todo lo que está en los menús "Electro" y "Tecnología",
// 6 meses en el resto. Si cambiás las categorías de esos menús (src/lib/menu.ts), la garantía las sigue.
import { MENU_GROUPS } from './menu';

export const GARANTIA = {
  general: 6,
  extendida: 12,
  gruposExtendidos: ['Electro', 'Tecnología'],
  resumen: 'Garantía oficial de la marca: 12 meses en electro y tecnología, y 6 meses en el resto de los productos.',
};

const CATEGORIAS_EXTENDIDAS = MENU_GROUPS.filter((g) => GARANTIA.gruposExtendidos.includes(g.label)).flatMap((g) => g.categories);

export function garantiaMeses(categoria: string | null) {
  return categoria && CATEGORIAS_EXTENDIDAS.includes(categoria) ? GARANTIA.extendida : GARANTIA.general;
}
