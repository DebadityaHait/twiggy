import type { CartView } from '../services/cart.ts';
import { baseName } from '../services/search.ts';
import type { Understanding } from './language.ts';
import type { Emit, Option, Toolbox } from './toolbox.ts';

/** What an engine gets to work with. Showing the preview and asking for the yes is done by genie.ts afterwards. */
export interface TurnContext {
  u: Understanding;
  box: Toolbox;
  emit: Emit;
  say: (english: string, hinglish?: string) => void;
  /** Everything said so far in this turn. */
  said: () => string;
}
export type MenuDish = Omit<Option, 'restaurant_id' | 'restaurant_name'> & { can_order: boolean };

export const loadCart = async (box: Toolbox): Promise<CartView> => {
  if (!box.cart) {
    const r = await box.call('view_cart');
    if (!r.ok) throw new Error(r.error.message);
  }
  return box.cart!;
};

/** "2 × Masala Dosa, Medu Vada" */
export const items = (usual: { items: { name: string; quantity: number }[] }) =>
  usual.items.map((i) => (i.quantity > 1 ? `${i.quantity} × ${i.name}` : i.name)).join(', ');

/** The first few that are different dishes, not sizes of one. */
export function distinct(options: Option[], n: number): Option[] {
  const seen = new Set<string>();
  return options
    .filter((o) => {
      const k = baseName(o.name);
      return !seen.has(k) && seen.add(k);
    })
    .slice(0, n);
}

/** The user picked something from a list they were shown, price included, so a price limit no longer applies. */
export async function takeOption({ box, say }: TurnContext, option: Option) {
  const state = box.state;
  const previous = state.picked
    ? (await loadCart(box)).items.find((i) => i.dish_id === state.picked && !i.guest_id)
    : undefined;
  if (state.picked && !previous)
    return say('That item changed. Please review your cart before choosing a replacement.');
  const quantity = previous?.quantity ?? state.quantity ?? 1;
  const result = await box.call('add_to_cart', {
    dish_id: option.dish_id,
    quantity,
    ...(previous ? { replace_dish_id: previous.dish_id } : {}),
  });
  if (!result.ok && result.error.code === 'CART_RESTAURANT_CONFLICT')
    return askToReplace(box, say, option, quantity, result.error.current_restaurant as { name: string });
  if (!result.ok) return say(result.error.message);
  if (state.limits.max_total != null && option.price * quantity > state.limits.max_total) delete state.limits.max_total;
  state.picked = null;
  state.quantity = null;
  state.options = [];
  say(
    `${quantity > 1 ? `${quantity} × ` : ''}${option.name} from ${option.restaurant_name}, good choice.`,
    `${option.name}, badhiya choice!`,
  );
}

export function askToReplace(
  box: Toolbox,
  say: TurnContext['say'],
  dish: Option,
  quantity: number,
  current: { name: string },
) {
  box.state.asked = { kind: 'replace', dish_id: dish.dish_id, name: dish.name, quantity, turn: box.state.turn };
  say(
    `${dish.name} is from ${dish.restaurant_name}, but your cart is from ${current.name}, and one order comes from one restaurant. Start a new cart with ${quantity > 1 ? `${quantity} × ` : ''}${dish.name} (₹${dish.price * quantity})?`,
    `${dish.name} ${dish.restaurant_name} se hai, par cart ${current.name} ka hai. Naya cart banau (₹${dish.price * quantity})?`,
  );
}
