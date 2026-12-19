import {mountOfficeEntry} from './office-entry.mjs?v=m1705';
const entry=mountOfficeEntry();
window.addEventListener('pagehide',()=>entry?.dispose());
