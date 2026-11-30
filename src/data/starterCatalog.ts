import type { InventoryCategory } from '../types/workshop';

export interface StarterPartSeed {
  name: string;
  sku: string;
  category: InventoryCategory;
  brand: string;
  compatibility: string;
  location: string;
  quantity: number;
  minQuantity: number;
  costPrice: number;
  salePrice: number;
}

export const STARTER_CATALOG: StarterPartSeed[] = [
  {
    name: 'Óleo Motul 5100 10W40 Semissintético 1L',
    sku: 'OL-MOT-5100',
    category: 'Oleos',
    brand: 'Motul',
    compatibility: 'Motos 4T em geral',
    location: 'Prateleira A1',
    quantity: 18,
    minQuantity: 6,
    costPrice: 44.0,
    salePrice: 68.0,
  },
  {
    name: 'Óleo Mobil Super Moto 20W50 Mineral 1L',
    sku: 'OL-MOB-2050',
    category: 'Oleos',
    brand: 'Mobil',
    compatibility: 'CG 125/150/160, Factor 125',
    location: 'Prateleira A2',
    quantity: 24,
    minQuantity: 8,
    costPrice: 24.5,
    salePrice: 42.0,
  },
  {
    name: 'Kit Relação Transmissão Aço 1045 c/ Retentor',
    sku: 'REL-CG160-VAZ',
    category: 'Transmissao',
    brand: 'Vaz Xtreme',
    compatibility: 'Honda CG 160 Titan / Fan / Start',
    location: 'Gaveta B3',
    quantity: 7,
    minQuantity: 3,
    costPrice: 118.0,
    salePrice: 195.0,
  },
  {
    name: 'Pastilha de Freio Dianteira',
    sku: 'FR-COB-N918',
    category: 'Freios',
    brand: 'Cobreq Street',
    compatibility: 'CG 150/160 ESD/EX, Bros 160',
    location: 'Gaveta C1',
    quantity: 12,
    minQuantity: 4,
    costPrice: 19.0,
    salePrice: 45.0,
  },
  {
    name: 'Vela de Ignição CPR8EA-9',
    sku: 'EL-NGK-CPR8',
    category: 'Eletrica',
    brand: 'NGK',
    compatibility: 'CG 160, Bros 160, Biz 125',
    location: 'Gaveta D2',
    quantity: 15,
    minQuantity: 5,
    costPrice: 18.0,
    salePrice: 38.0,
  },
  {
    name: 'Pneu Traseiro 90/90-18 Sem Câmara',
    sku: 'PN-PIR-9090',
    category: 'Pneus',
    brand: 'Pirelli City Dragon',
    compatibility: 'CG 125/150/160, YBR 125, Factor',
    location: 'Rack Pneus 1',
    quantity: 4,
    minQuantity: 2,
    costPrice: 185.0,
    salePrice: 289.0,
  },
  {
    name: 'Filtro de Óleo Elemento',
    sku: 'MOT-TEC-FO11',
    category: 'Motor',
    brand: 'Tecfil',
    compatibility: 'Fazer 250, Lander 250, Tenere 250',
    location: 'Prateleira A4',
    quantity: 9,
    minQuantity: 4,
    costPrice: 14.0,
    salePrice: 32.0,
  },
  {
    name: 'Bateria Selada 5Ah 12V',
    sku: 'EL-HEL-HTZ6',
    category: 'Eletrica',
    brand: 'Heliar',
    compatibility: 'CG 150/160, Biz 125, Bros 160',
    location: 'Bancada E1',
    quantity: 3,
    minQuantity: 2,
    costPrice: 135.0,
    salePrice: 225.0,
  },
];
