// Ready-made grooves to pick in the groove form (modules/groove.js), without browser code. Arabic rhythms (iqa'at) in 4/4,
// written for a drum kit: dum (low) = bass drum, tek (high) = snare, with eighths on the hi-hat. In eighths:
//   Maqsum D T - T D - T -     Baladi D D - T D - T -     Saidi D T - D D - T -
const HH = "|x-x-x-x-x-x-x-x-|";
const kit = (name, label, bpm, sd, bd) => ({ name, label, groove: "TimeSig=4/4&Div=16&Tempo=" + bpm + "&Measures=1&Title=" + name + "&H=" + HH + "&S=" + sd + "&K=" + bd });
const GROOVES = [
  kit("Maqsum", "Maqsum (Arabisch ritme)", 100, "|--o---o-----o---|", "|o-------o-------|"),
  kit("Baladi", "Baladi (Arabisch ritme)", 90, "|------o-----o---|", "|o-o-----o-------|"),
  kit("Saidi", "Saidi (Arabisch ritme)", 100, "|--o---------o---|", "|o-----o-o-------|")
];

export { GROOVES };
