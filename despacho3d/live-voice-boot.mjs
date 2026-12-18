import {mountLiveVoice} from './live-voice-core.mjs?v=manus1';
import {mountAvatarCard} from './avatar-card.mjs?v=126';

import {mountManus} from './manus-panel.mjs?v=1';
mountLiveVoice({mountAvatarCard,mountManus});
