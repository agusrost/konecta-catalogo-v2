import type { Role } from './types';

// Único lugar que decide qué lista de precios corresponde a cada rol.
// Invitado: sin precio. Cliente y distribuidor: la lista elegida en Ajustes.
// Especial (cuenta konectaml del sitio anterior): siempre lista 4.
export type PriceRow = { price_list_1: number | null; price_list_2: number | null; price_list_4?: number | null };
export type PriceList = 1 | 2 | 4;

export function listFor(role: Role, settings: Record<string, string | undefined>): PriceList | null {
  if (role === 'guest') return null;
  if (role === 'special') return 4;
  const v = role === 'distributor' ? settings.price_list_distributor : settings.price_list_client;
  return v === '2' ? 2 : 1;
}

export function pickPrice(list: PriceList | null, p: PriceRow): number | null {
  if (list === null) return null;
  const v = list === 4 ? p.price_list_4 : list === 2 ? p.price_list_2 : p.price_list_1;
  return v ?? null;
}

export const roleLabel = (role: Role) =>
  role === 'distributor' ? 'Distribuidor' : role === 'special' ? 'Especial' : 'Cliente';

export const listName = (role: Role) =>
  role === 'distributor' ? 'Distribuidores' : role === 'special' ? 'Especial (lista 4)' : 'Clientes';

export const roleFromProfile = (t: string): Role =>
  t === 'distributor' ? 'distributor' : t === 'special' ? 'special' : 'client';
