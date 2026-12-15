import { evaluateShowWhen } from '@/templates/base';
import { batteryTemplate } from '@/templates/battery';

/**
 * A battery information page keeps one rated capacity: in Ah (the default) or in Wh, chosen with
 * the "Capacity unit" field. When the user switches unit, the value typed for the other unit stays
 * in the form data (it is hidden, not deleted), so it would be saved and sent by the public
 * endpoint next to the new one. This drops the capacity that is not in use before saving.
 * Only the two capacity fields are touched, and only for the battery category.
 */
const CAPACITY_FIELD_IDS = ['info_rated_capacity_ah', 'info_rated_capacity_wh'] as const;

export function pruneUnusedBatteryCapacity(data: Record<string, unknown>): Record<string, unknown> {
  const questions = batteryTemplate.sections.flatMap(section => section.questions);
  let next = data;
  for (const id of CAPACITY_FIELD_IDS) {
    if (!(id in data)) continue;
    const question = questions.find(item => item.id === id);
    if (!question) continue;
    if (!evaluateShowWhen(question.showWhen, data)) {
      if (next === data) next = { ...data };
      delete next[id];
    }
  }
  return next;
}
