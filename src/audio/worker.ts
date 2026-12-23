import { serve } from '../kit/game/audio/bank';
import { BASE, PACKS } from './bank';

serve({ base: BASE, ...PACKS });
