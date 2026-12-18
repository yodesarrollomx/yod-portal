import {mountLiveVoice} from './live-voice-core.mjs?v=manus2';
import {mountAvatarCard} from './avatar-card.mjs?v=126';

import {mountManus} from './manus-panel.mjs?v=2';
mountLiveVoice({mountAvatarCard,mountManus});
