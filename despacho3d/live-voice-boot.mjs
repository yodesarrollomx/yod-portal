import {mountLiveVoice} from './live-voice-core.mjs?v=m1705';
import {mountAvatarCard} from './avatar-card.mjs?v=m1705';
import {mountManus} from './manus-panel.mjs?v=2';

mountLiveVoice({mountAvatarCard,mountManus});
