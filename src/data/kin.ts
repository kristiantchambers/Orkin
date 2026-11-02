/**
 * Family context for the groups named in the demo reports.
 * Descriptions stick to well-established, general facts. Individual traits
 * drawn in the app (fin and saddle shapes) are ILLUSTRATIONS for the
 * prototype, not photo-identification records.
 */
export interface KinFamily {
  key: string;
  name: string;
  population: 'southern-resident' | 'biggs';
  kind: string;
  about: string;
  /** illustrated members: fin height (0..1), fin lean (-1..1), notch position (0..1 or null), saddle style */
  members: { label: string; role: string; fin: number; lean: number; notch: number | null; saddle: 'open' | 'closed' | 'plain' }[];
}

export const KIN: KinFamily[] = [
  {
    key: 'J pod',
    name: 'J pod',
    population: 'southern-resident',
    kind: 'Southern Resident pod',
    about: 'One of the three Southern Resident pods (J, K and L), a fish-eating community that depends heavily on Chinook salmon. Southern Residents are listed as endangered in the United States and Canada. In autumn they often follow chum and Chinook salmon into Puget Sound.',
    members: [
      { label: 'Adult male', role: 'Tall, straight dorsal fin', fin: 1, lean: 0.05, notch: 0.62, saddle: 'open' },
      { label: 'Matriarch', role: 'Older female, curved fin', fin: 0.55, lean: 0.55, notch: null, saddle: 'closed' },
      { label: 'Adult female', role: 'Curved fin', fin: 0.52, lean: 0.5, notch: 0.4, saddle: 'plain' },
      { label: 'Juvenile', role: 'Small fin', fin: 0.38, lean: 0.35, notch: null, saddle: 'plain' },
    ],
  },
  {
    key: 'L pod',
    name: 'L pod',
    population: 'southern-resident',
    kind: 'Southern Resident pod',
    about: 'The largest of the three Southern Resident pods. Its members often travel in looser sub-groups. Like J and K pods, they are salmon specialists and are heard on hydrophones by their pod-specific calls.',
    members: [
      { label: 'Adult male', role: 'Tall fin, slight lean', fin: 0.95, lean: 0.15, notch: null, saddle: 'open' },
      { label: 'Adult female', role: 'Curved fin', fin: 0.55, lean: 0.55, notch: 0.55, saddle: 'closed' },
      { label: 'Young male', role: 'Fin starting to grow', fin: 0.62, lean: 0.25, notch: null, saddle: 'plain' },
    ],
  },
  {
    key: 'T49As',
    name: 'T49As',
    population: 'biggs',
    kind: 'Bigg’s killer whale matriline',
    about: 'Bigg’s killer whales hunt marine mammals such as harbor seals and sea lions. They travel in small family groups (matrilines) led by a mother, named with "T" catalog numbers. Their numbers in the Salish Sea have grown, and they are now seen year-round, often quietly, because sound would warn their prey.',
    members: [
      { label: 'Mother', role: 'Leads the family', fin: 0.6, lean: 0.4, notch: 0.5, saddle: 'closed' },
      { label: 'Adult son', role: 'Tall fin', fin: 0.98, lean: 0.08, notch: null, saddle: 'open' },
      { label: 'Daughter', role: 'Curved fin', fin: 0.52, lean: 0.5, notch: null, saddle: 'plain' },
      { label: 'Calf', role: 'Small fin', fin: 0.32, lean: 0.3, notch: null, saddle: 'plain' },
    ],
  },
  {
    key: 'T65As',
    name: 'T65As',
    population: 'biggs',
    kind: 'Bigg’s killer whale matriline',
    about: 'A Bigg’s killer whale family group. Like other Bigg’s matrilines, they move quickly between hunting areas and can cover long distances in a day.',
    members: [
      { label: 'Mother', role: 'Curved fin', fin: 0.58, lean: 0.5, notch: null, saddle: 'closed' },
      { label: 'Young male', role: 'Growing fin', fin: 0.7, lean: 0.2, notch: 0.7, saddle: 'open' },
      { label: 'Juvenile', role: 'Small fin', fin: 0.4, lean: 0.35, notch: null, saddle: 'plain' },
    ],
  },
];

export function kinFor(podLabel: string | null) {
  if (!podLabel) return null;
  const clean = podLabel.replace(/\s*\(.*\)\s*/g, '').trim();
  return KIN.find((k) => clean.startsWith(k.key)) ?? null;
}
