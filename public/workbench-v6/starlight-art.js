/* Starlight Studio: original, responsive SVG artwork. No external assets. */
(function () {
  'use strict';

  const S = window.Starlight = window.Starlight || {};
  let serial = 0;
  const ink = '#493653';
  const outline = '#4A3B65';
  const mint = '#52EEDB';
  const pink = '#FF60C9';
  const violet = '#B5A4FC';
  const yellow = '#EDFF89';
  const nextId = function (kind) { return 'sl-' + kind + '-' + (++serial); };
  const paint = function (id, name) { return 'url(#' + id + '-' + name + ')'; };
  const numericSize = function (value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? Math.min(n, 4096) : fallback;
  };

  // Component-level calibration for the map. Moves are measured in the shared
  // 290-unit island frame, independent of the screen size or stage dimensions.
  // Other classroom illustrations continue to use their original composition.
  const mapPartLayout = {
    lyrics: {
      cable:{pivot:[124,204],scale:[1.12,1],move:[13,0]},
      speaker:{pivot:[235,215],scale:[1.05,1.05],move:[18,-2]},
      microphone:{pivot:[166,223],scale:[.95,.95],move:[14,0]},
      bubble:{pivot:[234,118],scale:[1.05,.90],move:[18,5]},
      note:{pivot:[80,108],scale:[.90,.90],move:[25,-5]},
      spark:{pivot:[92,53],scale:[1.30,1.30],move:[20,5]},
      smallSpark:{pivot:[235,123],move:[-8,9]},
      dot:{pivot:[77,159],move:[-10,15]}
    },
    composer: {
      kit:{pivot:[160,232],move:[-12,3]},
      mintTom:{pivot:[130.5,145.75],scale:[1.02,.90],move:[0,5]},
      pinkTom:{pivot:[183.5,138.75],scale:[1.02,.80],move:[0,5]},
      violetTom:{pivot:[226.5,197.75],scale:[1,.90]},
      sticks:{pivot:[153,95],move:[0,13]}
    },
    echo: {
      note:{pivot:[137,195],scale:[1.12,.95],move:[9,4]},
      wand:{pivot:[61,216],move:[8,0]}
    },
    star: {
      leftSpeaker:{pivot:[79.5,209],scale:[1,.85],move:[8,-3]},
      rightSpeaker:{pivot:[251,206],scale:[1,.85],move:[0,-5]},
      equalizer:{pivot:[164,132],scale:[.93,.93],move:[6,10]},
      record:{pivot:[161,99],scale:[.95,.95],move:[6,12]},
      keyboard:{pivot:[158,195],scale:[.95,.82],move:[6,3]},
      leftSpark:{pivot:[80,60],move:[8,-3]},
      rightSpark:{pivot:[252,74],move:[-7,0]},
      note:{pivot:[65,99],move:[13,7]}
    }
  };

  function mapPartStart(stage,name,mapMode) {
    if(!mapMode) return '';
    const p=mapPartLayout[stage][name],pivot=p.pivot||[160,215.4];
    const scale=p.scale||[1,1],move=p.move||[0,0];
    const round=n=>Math.round(n*100000)/100000;
    const tx=pivot[0]*(1-scale[0])+move[0]/.7875;
    const ty=pivot[1]*(1-scale[1])+move[1]/.7875;
    return '<g data-map-art-part="'+name+'" transform="matrix('+[scale[0],0,0,scale[1],tx,ty].map(round).join(' ')+')">';
  }
  const mapPartEnd = mapMode => mapMode ? '</g>' : '';

  function svg(content, size, viewBox, className) {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + viewBox +
      '" class="sl-art ' + className +
      '" aria-hidden="true" focusable="false" style="width:' + size +
      'px;max-width:100%;height:auto;vertical-align:middle;overflow:visible">' +
      content + '</svg>';
  }

  function gradients(id) {
    const stops = {
      pink: ['#FFD1F1', '#FF84D8', '#EF51BA'],
      mint: ['#C3FFF5', '#71EDDA', '#31BEAD'],
      violet: ['#E9E2FF', '#BAA8F7', '#8B75CB'],
      yellow: ['#FFFFDF', '#EEFA9C', '#C9D773'],
      ink: ['#504367', '#302847', '#19172D'],
      platform: ['#655185', '#413558', '#2A233E'],
      cream: ['#FFFFFF', '#F4F0E6', '#CEC7D7']
    };
    let out = '<defs>';
    Object.keys(stops).forEach(function (name) {
      out += '<linearGradient id="' + id + '-' + name +
        '" x1="0" y1="0" x2="0.8" y2="1"><stop offset="0" stop-color="' +
        stops[name][0] + '"/><stop offset=".53" stop-color="' +
        stops[name][1] + '"/><stop offset="1" stop-color="' + stops[name][2] +
        '"/></linearGradient>';
    });
    out += '<radialGradient id="' + id + '-halo"><stop stop-color="#B5A4FC" stop-opacity=".19"/>' +
      '<stop offset="1" stop-color="#B5A4FC" stop-opacity="0"/></radialGradient>' +
      '<linearGradient id="' + id + '-shine" x1="0" y1="0" x2="1" y2="1">' +
      '<stop stop-color="#FFFFFF" stop-opacity=".58"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/></linearGradient>' +
      '</defs>';
    return out;
  }

  function sparkle(x, y, r, color, opacity) {
    return '<path d="M' + x + ' ' + (y - r) + ' Q' + (x + r * .18) + ' ' +
      (y - r * .18) + ' ' + (x + r) + ' ' + y + ' Q' + (x + r * .18) + ' ' +
      (y + r * .18) + ' ' + x + ' ' + (y + r) + ' Q' + (x - r * .18) + ' ' +
      (y + r * .18) + ' ' + (x - r) + ' ' + y + ' Q' + (x - r * .18) + ' ' +
      (y - r * .18) + ' ' + x + ' ' + (y - r) + 'Z" fill="' + color +
      '" opacity="' + (opacity === undefined ? 1 : opacity) + '"/>';
  }

  function littleNote(x, y, scale, color, rotation) {
    return '<g transform="translate(' + x + ' ' + y + ') rotate(' + (rotation || 0) +
      ') scale(' + scale + ')"><path d="M11 4V29" fill="none" stroke="' + color +
      '" stroke-width="5" stroke-linecap="round"/><path d="M11 4C21 6 27 12 25 20C21 16 17 14 11 15Z" fill="' +
      color + '"/><ellipse cx="5" cy="30" rx="9" ry="6" transform="rotate(-18 5 30)" fill="' +
      color + '"/></g>';
  }

  const icons = {
    'arrow-left': '<path d="M19 12H5m6-6-6 6 6 6"/>',
    'arrow-right': '<path d="M5 12h14m-6-6 6 6-6 6"/>',
    'arrow-up-right': '<path d="m5 19 14-14M7 5h12v12"/>',
    'chevron-left': '<path d="m14 6-6 6 6 6"/>',
    'chevron-right': '<path d="m10 6 6 6-6 6"/>',
    'chevron-down': '<path d="m6 9 6 6 6-6"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    x: '<path d="m6 6 12 12M18 6 6 18"/>',
    play: '<path d="m9 5 10 7-10 7Z" fill="currentColor" stroke="none"/>',
    pause: '<path d="M8 5v14M16 5v14" stroke-width="3.5"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/>',
    volume: '<path d="m11 4-5 4H3v8h3l5 4ZM15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
    'volume-x': '<path d="m11 4-5 4H3v8h3l5 4Zm5 5 5 6m0-6-5 6"/>',
    settings: '<path d="m9 3-.5 2.2-2 .9-1.9-.7L2.5 9l1.7 1.5v3L2.5 15l2.1 3.6 1.9-.7 2 .9L9 21h6l.5-2.2 2-.9 1.9.7 2.1-3.6-1.7-1.5v-3L21.5 9l-2.1-3.6-1.9.7-2-.9L15 3Z"/><circle cx="12" cy="12" r="3"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 4 2c-1.2.8-1.5 1.2-1.5 2.5"/><circle cx="12" cy="17" r=".8" fill="currentColor" stroke="none"/>',
    home: '<path d="m3 11 9-8 9 8M5 10v10h5v-6h4v6h5V10"/>',
    map: '<path d="m3 5 6-2 6 3 6-2v15l-6 2-6-3-6 2ZM9 3v15m6-12v15"/>',
    music: '<path d="M9 17V5l11-2v12M9 9l11-2"/><ellipse cx="6" cy="18" rx="3" ry="2.5"/><ellipse cx="17" cy="16" rx="3" ry="2.5"/>',
    mic: '<rect x="8" y="2" width="8" height="13" rx="4"/><path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 9v3m-4 0h8M9 7h3M9 10h3"/>',
    drum: '<ellipse cx="12" cy="9" rx="9" ry="4"/><path d="M3 9v9c0 5 18 5 18 0V9M3 12l4 8 5-7 5 7 4-8M5 2l12 5M19 2 7 7"/>',
    wand: '<path d="m4 20 10-10m-7 7 3 3M17 2l1.2 3.8L22 7l-3.8 1.2L17 12l-1.2-3.8L12 7l3.8-1.2ZM4 4v4M2 6h4m14 10v4m-2-2h4"/>',
    star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z"/>',
    sparkles: '<path d="m12 3 2.3 6.7L21 12l-6.7 2.3L12 21l-2.3-6.7L3 12l6.7-2.3ZM20 2v4m-2-2h4M3 19v3m-1.5-1.5h3"/>',
    repeat: '<path d="M4 10V8a3 3 0 0 1 3-3h12m-4-4 4 4-4 4M20 14v2a3 3 0 0 1-3 3H5m4 4-4-4 4-4"/>',
    shuffle: '<path d="M3 6h3c5 0 7 12 12 12h3m-4-4 4 4-4 4M3 18h3c2 0 3-2 5-5m3-5c1-1 2-2 4-2h3m-4-4 4 4-4 4"/>',
    undo: '<path d="M4 4v6h6M4 10a8 8 0 1 1 1 8"/>',
    trash: '<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    expand: '<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M3 3l6 6m12-6-6 6M3 21l6-6m12 6-6-6"/>',
    lock: '<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
    unlock: '<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 7.7-1.5M12 14v3"/>',
    grip: '<g fill="currentColor" stroke="none"><circle cx="8" cy="5" r="1.5"/><circle cx="16" cy="5" r="1.5"/><circle cx="8" cy="12" r="1.5"/><circle cx="16" cy="12" r="1.5"/><circle cx="8" cy="19" r="1.5"/><circle cx="16" cy="19" r="1.5"/></g>',
    upload: '<path d="M12 16V3m-5 5 5-5 5 5M4 15v6h16v-6"/>',
    download: '<path d="M12 3v13m-5-5 5 5 5-5M4 17v4h16v-4"/>',
    headphones: '<path d="M4 14v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="12" width="5" height="9" rx="2"/><rect x="16" y="12" width="5" height="9" rx="2"/>',
    lightbulb: '<path d="M8 16c0-3-3-3.5-3-7a7 7 0 0 1 14 0c0 3.5-3 4-3 7ZM9 19h6m-5 3h4M10 9l2 2 2-2m-2 2v5"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    'eye-off': '<path d="m3 3 18 18M10 5c.7-.1 1.3-.1 2-.1 6.5 0 10 7.1 10 7.1a19 19 0 0 1-3.5 4.2M6 6.5A21 21 0 0 0 2 12s3.5 7 10 7c1.5 0 2.8-.3 4-.9M9.8 9.8a3.1 3.1 0 0 0 4.4 4.4"/>',
    rotate: '<path d="M20 4v6h-6M20 10a8 8 0 1 0 .1 5"/>',
    keyboard: '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M7 16h10" stroke-width="2.3"/>',
    hand: '<path d="M8 13V6a1.5 1.5 0 0 1 3 0v5m0-1V4a1.5 1.5 0 0 1 3 0v7m0-1V5.5a1.5 1.5 0 0 1 3 0V12m0-2V8a1.5 1.5 0 0 1 3 0v7a7 7 0 0 1-13 3l-3-5a1.7 1.7 0 0 1 2.6-2Z"/>'
  };

  const iconAliases = {
    'undo-2': 'undo',
    'volume-2': 'volume',
    square: 'stop',
    'wand-sparkles': 'wand',
    'sliders-horizontal': 'settings',
    'rotate-ccw': 'rotate',
    'music-2': 'music',
    'person-standing': 'star'
  };

  S.icon = function (name, size) {
    size = numericSize(size, 20);
    name = Object.prototype.hasOwnProperty.call(iconAliases, name) ? iconAliases[name] : name;
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" class="sl-icon" ' +
      'aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" ' +
      'stroke-linecap="round" stroke-linejoin="round" style="width:' + size + 'px;height:' +
      size + 'px;max-width:100%;flex-shrink:0;vertical-align:middle">' +
      (Object.prototype.hasOwnProperty.call(icons, name) ? icons[name] : icons.star) + '</svg>';
  };

  const restingLegs = ['M108 136L106 195', 'M132 136L134 195'];
  const restingFeet = [[103,200], [138,200]];
  const restingArms = ['M77 114Q67 137 72 159', 'M165 114Q175 137 170 159'];
  const restingHands = [[72,159,177], [170,159,177]];
  const standing = {legs:restingLegs, feet:restingFeet, arms:restingArms, hands:restingHands};
  function pointing(side, x, y, angle) {
    const arms = restingArms.slice(), hands = restingHands.slice();
    const right = side === 'right', index = right ? 1 : 0;
    arms[index] = 'M' + (right ? 165 : 77) + ' 114L' + x + ' ' + y;
    hands[index] = [x, y, angle, true, 'point'];
    return {...standing, arms, hands};
  }
  const poses = {
    stand: standing,
    squat: {
      arms:['M77 114Q66 140 91 149','M165 114Q179 140 150 149'],
      hands:[[91,149,135,true],[150,149,-135,true]],
      legs:['M108 136L82 149L101 169','M132 136L159 149L140 169'],
      feet:[[96,172],[145,172]], transform:'translate(0 28)', front:true
    },
    hop: {
      arms:['M77 114L60 125L45 103','M165 114L184 102L179 83'],
      hands:[[45,102,-14,true],[179,82,12,true]],
      legs:['M108 136L105 184','M132 136L154 154L140 165'],
      feet:[[101,189],[137,165,22]], headTilt:-5
    },
    sit: {
      arms:['M77 114Q62 130 58 154','M165 114Q161 133 149 143'],
      hands:[[58,154,166],[149,143,120,true]],
      legs:['M107 136Q115 138 137 122Q144 118 150 126L173 151',
            'M131 137Q142 138 155 126Q163 120 169 130L192 149'],
      feet:[[177,153,-9],[196,150,-9]], transform:'translate(-5 48)', front:true
    },
    kick: {
      arms:['M77 114L54 135L43 128','M165 114Q184 122 187 98'],
      hands:[[42,128,-90,true],[187,97,12,true]],
      legs:['M108 136L103 196','M132 136L158 151L192 131'],
      feet:[[99,200],[196,128,-37]], headTilt:-6
    },
    'point-to-the-left': pointing('left',32,114,-90),
    'point-to-the-right': pointing('right',207,114,90),
    'point-up': pointing('right',174,48,0),
    'point-down': pointing('left',69,174,180),
    'big-x': {
      arms:['M77 114L25 111','M165 114L215 111'],
      hands:[[24,111,-90],[216,111,90]],
      legs:['M108 136L73 194','M132 136L168 194'],
      feet:[[69,198,-10],[172,198,10]]
    },
    'side-bend': {
      arms:['M84 110Q49 118 91 143','M146 108Q139 43 78 54'],
      hands:[[91,143,83,true],[78,54,-94]],
      legs:['M108 136L81 195','M132 136L157 195'],
      feet:[[77,200],[161,200]], headTilt:-22, front:true
    },
    'head-pat': {...standing, arms:[restingArms[0],'M165 114Q194 62 137 63'],
      hands:[restingHands[0],[136,63,-90,true]], front:true},
    'shoulder-pat': {...standing, arms:['M77 114Q96 144 154 110',restingArms[1]],
      hands:[[154,110,55,true],restingHands[1]], front:true},
    snap: {...standing, arms:[restingArms[0],'M165 114Q185 125 188 91'],
      hands:[restingHands[0],[188,91,15,true]],
      extra:'<path d="m183 78-2-6m11 6 3-7m3 12 6-3" fill="none" stroke="#B5A4FC" stroke-width="2.6" stroke-linecap="round"/>'},
    'touch-toes': {arms:['M77 114Q54 129 79 157','M165 114Q184 127 163 157'],
      hands:[[79,157,160],[163,157,-160]],legs:['M108 136L83 161','M132 136L158 161'],
      feet:[[80,165],[162,165]],transform:'translate(0 35)',headTilt:10,front:true},
    wave: {
      arms: ['M76 114Q53 122 47 150', 'M166 113Q191 111 187 84L198 59'],
      hands: [[47, 151, 175], [198, 57, 17]],
      legs: ['M108 136L107 195', 'M132 136L135 195'],
      feet: [[104, 200], [138, 200]],
      extra: '<path d="M208 65q12 11 2 23m-10-16q7 7 1 14" fill="none" stroke="#B5A4FC" stroke-width="3" stroke-linecap="round"/>'
    },
    arms: {
      arms: ['M77 112Q52 102 57 76L62 47', 'M165 112Q190 102 184 75L179 47'],
      hands: [[62, 46, -12], [179, 46, 12]],
      legs: ['M108 136L100 195', 'M132 136L141 195'],
      feet: [[97, 200], [144, 200]],
      extra: '<path d="M46 42v-9m7 3-4-6m144 11v-9m-7 3 4-6" fill="none" stroke="#EDFF89" stroke-width="3" stroke-linecap="round"/>'
    },
    circle: {
      arms: ['M77 111C54 98 50 70 66 51C79 35 97 32 110 36', 'M165 111C188 98 192 70 177 51C165 36 148 32 135 36'],
      hands: [[111, 36, 90], [134, 36, -90]],
      legs: ['M108 136L104 195', 'M132 136L138 195'],
      feet: [[101, 200], [141, 200]],
      extra: '<path d="M80 23Q121 5 160 25m-8-1 9 2-2-9" fill="none" stroke="#B5A4FC" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>'
    },
    heart: {
      arms: ['M76 114Q79 143 103 140L113 128', 'M166 114Q163 143 139 140L128 128'],
      hands: [[114, 128, -20, true], [127, 128, 20, true]],
      legs: ['M108 136L108 195', 'M132 136L132 195'],
      feet: [[105, 200], [135, 200]],
      front: true, happy: true,
      extra: '<path d="M120 144c-4-6-15-11-15-17 0-8 11-10 15-3 4-7 15-5 15 3 0 6-11 11-15 17Z" fill="#FF60C9" stroke="#B44B91" stroke-width="1.8"/>' +
        sparkle(187, 84, 7, pink, .8) + sparkle(53, 93, 4, pink, .5)
    },
    jump: {
      arms: ['M77 112L57 91L43 74', 'M165 112L186 92L199 73'],
      hands: [[42, 73, -37], [200, 72, 37]],
      legs: ['M108 136L96 168L77 157', 'M132 136L147 168L167 155'],
      feet: [[74, 157, -35], [170, 155, 35]],
      transform: 'translate(0 -16)', happy: true,
      extra: '<path d="M61 174l-8 12m125-14 9 12" fill="none" stroke="#EDFF89" stroke-width="3" stroke-linecap="round"/>'
    },
    knees: {
      arms: ['M77 115Q66 144 96 161', 'M166 115Q178 144 144 161'],
      hands: [[96, 161, 125, true], [144, 161, -125, true]],
      legs: ['M108 136L93 161L107 180', 'M132 136L146 161L132 180'],
      feet: [[104, 184], [136, 184]],
      transform: 'translate(0 16)', front: true,
      extra: '<path d="m82 157-7-4m14 13-7 2m74-10 7-4m-14 13 7 2" fill="none" stroke="#B5A4FC" stroke-width="2.5" stroke-linecap="round"/>'
    },
    chest: {
      arms: ['M76 114Q84 151 113 133', 'M166 114Q158 147 131 137'],
      hands: [[113, 131, -40, true], [130, 137, 70, true]],
      legs: ['M108 136L105 195', 'M132 136L135 195'],
      feet: [[102, 200], [139, 200]],
      front: true,
      extra: '<path d="M103 128l-5-4m7 10-7 1m39-7 5-4" fill="none" stroke="#EDFF89" stroke-width="2.3" stroke-linecap="round"/>'
    },
    clap: {
      arms: ['M76 114Q68 148 103 148L117 132', 'M166 114Q175 148 138 148L124 132'],
      hands: [[117, 132, -20], [124, 132, 20]],
      legs: ['M108 136L102 195', 'M132 136L141 195'],
      feet: [[99, 200], [144, 200]],
      front: true, happy: true,
      extra: '<path d="M102 139l-8 1m5-10-5-4m46 13 8 1m-5-10 5-4M120 151v7" fill="none" stroke="#EDFF89" stroke-width="2.5" stroke-linecap="round"/>'
    },
    stamp: {
      arms: ['M77 114Q53 120 63 152', 'M165 114Q185 128 174 145'],
      hands: [[63, 152, 155, true], [174, 145, -145, true]],
      legs: ['M108 136L106 193', 'M132 136L151 158L146 195'],
      feet: [[103, 199], [149, 200]],
      headTilt: -5,
      extra: '<path d="M167 184v12m-4-4 4 5 4-5m-29 15-4 5m15-5 4 5m-2-8 8 2" fill="none" stroke="#EDFF89" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/>'
    },
    stretch: {
      arms: ['M77 113Q53 104 28 103', 'M165 113Q189 104 213 103'],
      hands: [[27, 103, -88], [214, 103, 88]],
      legs: ['M108 136L92 195', 'M132 136L149 195'],
      feet: [[88, 200], [153, 200]],
      extra: '<path d="M45 94H27m7-4-7 4 7 4m162-4h18m-7-4 7 4-7 4" fill="none" stroke="#B5A4FC" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>'
    },
    turn: {
      arms: ['M77 114Q52 101 53 126', 'M165 114Q190 111 183 89'],
      hands: [[53, 126, 155], [183, 89, 10]],
      legs: ['M108 136L129 195', 'M132 136L108 195'],
      feet: [[133, 200, 12], [104, 200, -12]],
      transform: 'rotate(-7 120 177)', headTilt: 4,
      behind: '<path d="M172 190c15 4 24 9 24 15 0 11-34 20-76 20-38 0-70-8-75-17m5 8-6-8 9-2" fill="none" stroke="#B5A4FC" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity=".8"/>'
    },
    breath: {
      arms: ['M77 114Q68 140 99 146', 'M165 114Q174 140 141 146'],
      hands: [[99, 146, -75, true], [141, 146, 75, true]],
      legs: ['M108 136L103 195', 'M132 136L139 195'],
      feet: [[100, 200], [142, 200]],
      front: true, happy: true, breathing: true,
      behind: '<ellipse cx="121" cy="115" rx="76" ry="64" fill="none" stroke="#52EEDB" stroke-width="2" stroke-dasharray="3 9" opacity=".45"/>' +
        '<path d="M187 86q16-8 27 0m-22 12q14-5 23 0M50 86q-16-8-27 0m22 12q-14-5-23 0" fill="none" stroke="#B5A4FC" stroke-width="3" stroke-linecap="round" opacity=".7"/>'
    }
  };

  S.poseFor = id => {
    const basic={'Arms Circle':'circle','Make A Heart':'heart',Jump:'jump','Arms up':'arms','Knee Pat':'knees','Chest Pat':'chest',Stomp:'stamp',Wave:'wave','Open your arms':'stretch'};
    const pose=basic[id] || id.toLowerCase().replaceAll(' ', '-');
    return Object.hasOwn(poses,pose) ? pose : null;
  };
  if (S.caseActivity && S.state.composer?.character === 'Poppy') {
    S.data.actions = S.data.actions.map(entry => {
      const pose = S.poseFor(entry.id);
      return !entry.art && Object.hasOwn(poses,pose) ? {...entry, art:pose} : entry;
    });
  }

  const characterColors = {
    Poppy: { light: '#FFD2E9', mid: '#F7ADCE', low: '#E78CB5', edge: '#BB6F97', cheek: '#ED8EB5' },
    PoppyMint: { light: '#D0FFF2', mid: '#90E8CF', low: '#60CCB5', edge: '#429F93', cheek: '#F5A8CD' },
    PoppyViolet: { light: '#E8DFFF', mid: '#C4B1EF', low: '#A38BCD', edge: '#8870B1', cheek: '#EAA0CD' }
  };

  function limb(d, colors, width) {
    width = width || 6;
    return '<path d="' + d + '" fill="none" stroke="' + colors.edge +
      '" stroke-width="' + (width + 1) + '" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="' + d + '" fill="none" stroke="' + colors.mid + '" stroke-width="' +
      (width - 1.3) + '" stroke-linecap="round" stroke-linejoin="round"/>';
  }

  function hand(data, colors) {
    return '<g transform="translate(' + data[0] + ' ' + data[1] + ') rotate(' + (data[2] || 0) + ')">' +
      '<ellipse cx="0" cy="1" rx="5" ry="5.6" fill="' + colors.light + '" stroke="' + colors.edge +
      '" stroke-width="1.4"/>' + (data[4] === 'point' ? limb('M0 0L0 -12', colors, 4.3) : data[3] ? '' :
        '<path d="M-3-1v-5m3 4v-6m3 7 2-5" fill="none" stroke="' + colors.mid +
        '" stroke-width="2.5" stroke-linecap="round"/>') + '</g>';
  }

  function cloudHead(id, colors, pose) {
    const face = pose.happy
      ? '<path d="M101 111q4-5 8 0m22 0q4-5 8 0" fill="none" stroke="' + ink + '" stroke-width="2.7" stroke-linecap="round"/>'
      : '<ellipse cx="105" cy="111" rx="2.3" ry="3.4" fill="' + ink + '"/><ellipse cx="135" cy="111" rx="2.3" ry="3.4" fill="' + ink + '"/>';
    return '<g transform="rotate(' + (pose.headTilt || 0) + ' 120 109)">' +
      '<path d="M80 90C76 80 84 72 95 75C99 58 119 60 126 70C138 58 155 69 153 80C168 77 177 87 172 98C188 102 190 116 179 122C181 135 168 143 157 137C147 150 131 144 122 139C110 150 94 145 88 137C73 143 60 133 65 121C51 113 57 97 70 96C69 88 75 87 80 90Z" fill="' +
      paint(id, 'body') + '" stroke="' + colors.edge + '" stroke-width="2.1" stroke-linejoin="round"/>' +
      '<path d="M84 85q1-9 10-7m9-5q9-9 18-1m11 0q10-4 14 5" fill="none" stroke="#FFFFFF" stroke-opacity=".47" stroke-width="3.3" stroke-linecap="round"/>' +
      '<path d="M82 94q-9 3-6 11m70-21q10 1 10 11m-68 22q-8 7 1 12m64-14q10 6 0 14M95 88q4 7-2 12m35-20q-4 5 0 9M71 115q-5 4 0 10m99-14q6 4 1 10" fill="none" stroke="' +
      colors.edge + '" stroke-opacity=".33" stroke-width="1.6" stroke-linecap="round"/>' +
      '<ellipse cx="95" cy="121" rx="7" ry="3.8" fill="' + colors.cheek + '" opacity=".43"/>' +
      '<ellipse cx="145" cy="121" rx="7" ry="3.8" fill="' + colors.cheek + '" opacity=".43"/>' +
      face + (pose.breathing
        ? '<ellipse cx="120" cy="123" rx="3.1" ry="4" fill="none" stroke="' + ink + '" stroke-width="2"/>'
        : '<path d="M114 122q6 7 12 0" fill="none" stroke="' + ink + '" stroke-width="2.3" stroke-linecap="round"/>') +
      '</g>';
  }

  S.character = function (actionId, character, size) {
    actionId = actionId || 'wave';
    const pose = poses[actionId] || poses.wave;
    const colors = characterColors[character] || characterColors.Poppy;
    const id = nextId('poppy');
    let out = '<defs><linearGradient id="' + id + '-body" x1="0" y1="0" x2=".8" y2="1">' +
      '<stop stop-color="' + colors.light + '"/><stop offset=".58" stop-color="' + colors.mid +
      '"/><stop offset="1" stop-color="' + colors.low + '"/></linearGradient></defs>';
    out += '<ellipse cx="121" cy="215" rx="' + (actionId === 'jump' ? 30 : 39) +
      '" ry="6.5" fill="#151329" opacity=".23"/>';
    out += pose.behind || '';
    out += '<g class="sl-character-pose" transform="' + (pose.transform || 'translate(0 0)') + '">';
    pose.legs.forEach(function (d) { out += limb(d, colors, 6.2); });
    pose.feet.forEach(function (p) {
      out += '<ellipse cx="' + p[0] + '" cy="' + p[1] + '" rx="10" ry="4.8" transform="rotate(' +
        (p[2] || 0) + ' ' + p[0] + ' ' + p[1] + ')" fill="' + colors.mid + '" stroke="' +
        colors.edge + '" stroke-width="1.5"/>';
    });
    if (!pose.front) pose.arms.forEach(function (d) { out += limb(d, colors); });
    out += cloudHead(id, colors, pose);
    if (pose.front) pose.arms.forEach(function (d) { out += limb(d, colors); });
    pose.hands.forEach(function (p) { out += hand(p, colors); });
    out += pose.extra || '';
    out += '</g>';
    return svg(out, numericSize(size, 160), '0 0 240 240', 'sl-character');
  };

  function instrumentShape(name, id) {
    const pk = paint(id, 'pink');
    const mt = paint(id, 'mint');
    const vl = paint(id, 'violet');
    const yl = paint(id, 'yellow');
    const dk = paint(id, 'ink');
    const cr = paint(id, 'cream');
    let out = '';
    switch (name) {
      case 'maraca':
        out = '<g transform="rotate(-23 43 65)"><rect x="36" y="53" width="12" height="47" rx="6" fill="' +
          cr + '" stroke="' + outline + '" stroke-width="2.3"/><ellipse cx="42" cy="39" rx="20" ry="27" fill="' +
          mt + '" stroke="' + outline + '" stroke-width="2.3"/><path d="M23 32q19 13 38 0v12q-19 13-38 0Z" fill="' +
          yl + '"/><path d="M32 21q-7 5-7 13" fill="none" stroke="#FFF" stroke-width="3" stroke-linecap="round" opacity=".7"/></g>' +
          '<g transform="rotate(23 80 67)"><rect x="74" y="57" width="12" height="43" rx="6" fill="' +
          cr + '" stroke="' + outline + '" stroke-width="2.3"/><ellipse cx="80" cy="43" rx="19" ry="25" fill="' +
          pk + '" stroke="' + outline + '" stroke-width="2.3"/><path d="M62 36q18 12 36 0v12q-18 12-36 0Z" fill="' +
          vl + '"/><path d="M69 29q-5 4-5 10" fill="none" stroke="#FFF" stroke-width="3" stroke-linecap="round" opacity=".65"/></g>';
        break;
      case 'drum':
        out = '<path d="M23 41v42c0 24 74 24 74 0V41Z" fill="' + pk + '" stroke="' + outline +
          '" stroke-width="2.5"/><path d="m26 52 12 40 15-33 14 34 15-33 12 24" fill="none" stroke="' +
          yellow + '" stroke-width="3.4" stroke-linejoin="round"/><path d="M23 80c0 23 74 23 74 0v8c0 23-74 23-74 0Z" fill="' +
          vl + '" stroke="' + outline + '" stroke-width="2"/><ellipse cx="60" cy="41" rx="37" ry="16" fill="' +
          mt + '" stroke="' + outline + '" stroke-width="2.5"/><ellipse cx="60" cy="40" rx="29" ry="11" fill="' +
          cr + '" stroke="' + outline + '" stroke-width="1.5"/><path d="m26 16 52 24m18-27L47 43" fill="none" stroke="' +
          outline + '" stroke-width="7" stroke-linecap="round"/><path d="m26 15 52 24m18-27L47 42" fill="none" stroke="' +
          yellow + '" stroke-width="4" stroke-linecap="round"/><ellipse cx="27" cy="16" rx="7" ry="4" transform="rotate(24 27 16)" fill="' +
          pk + '"/><ellipse cx="96" cy="13" rx="7" ry="4" transform="rotate(-30 96 13)" fill="' + mt + '"/>';
        break;
      case 'tambourine': {
        out = '<g transform="rotate(-15 60 58)"><circle cx="60" cy="58" r="43" fill="' + vl + '" stroke="' +
          outline + '" stroke-width="2.5"/><circle cx="60" cy="58" r="31" fill="#F4E4F3" fill-opacity=".12" stroke="' +
          outline + '" stroke-width="2"/><circle cx="60" cy="58" r="37" fill="none" stroke="#F0DFFF" stroke-opacity=".7" stroke-width="2"/>';
        [0, 60, 120, 180, 240, 300].forEach(function (a) {
          out += '<g transform="rotate(' + a + ' 60 58)"><rect x="51" y="12" width="18" height="15" rx="4" fill="' +
            outline + '"/><ellipse cx="60" cy="17" rx="11" ry="3.8" fill="' + yl + '" stroke="' +
            outline + '" stroke-width="1"/><ellipse cx="60" cy="23" rx="11" ry="3.8" fill="' + yl +
            '" stroke="' + outline + '" stroke-width="1"/></g>';
        });
        out += '</g>';
        break;
      }
      case 'bell':
        out = '<rect x="52" y="10" width="16" height="31" rx="8" fill="' + vl + '" stroke="' + outline +
          '" stroke-width="2.4"/><path d="M43 42c0-14 34-14 34 0 0 24 5 33 18 42 4 3 2 10-4 10H29c-6 0-8-7-4-10 13-9 18-18 18-42Z" fill="' +
          yl + '" stroke="' + outline + '" stroke-width="2.5"/><ellipse cx="60" cy="90" rx="35" ry="10" fill="' +
          dk + '" stroke="' + outline + '" stroke-width="2"/><ellipse cx="60" cy="94" rx="8" ry="10" fill="' +
          pk + '" stroke="' + outline + '" stroke-width="2"/><path d="M50 46q0 21-10 32" fill="none" stroke="#FFF" stroke-opacity=".65" stroke-width="4" stroke-linecap="round"/>';
        break;
      case 'triangle':
        out = '<path d="M59 18q5-10 11-5" fill="none" stroke="' + violet +
          '" stroke-width="3" stroke-linecap="round"/><path d="M62 24 23 94h65M98 85 65 25" fill="none" stroke="' +
          outline + '" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/><path d="M62 24 23 94h65M98 85 65 25" fill="none" stroke="' +
          mt + '" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/><path d="m98 28-43 53" fill="none" stroke="' +
          outline + '" stroke-width="7" stroke-linecap="round"/><path d="m97 28-42 53" fill="none" stroke="' +
          yl + '" stroke-width="4" stroke-linecap="round"/><path d="m96 29 8-10" fill="none" stroke="' +
          pk + '" stroke-width="9" stroke-linecap="round"/>';
        break;
      case 'woodblock':
        out = '<path d="M18 71c-3-24 12-39 36-35 17-8 32 8 31 28 10 29-21 44-42 35C27 100 18 87 18 71Z" fill="' +
          yl + '" stroke="' + outline + '" stroke-width="2.5"/><path d="M27 71q22 16 51-4" fill="none" stroke="' +
          outline + '" stroke-width="7" stroke-linecap="round"/><path d="M31 49q14-10 23 1t-6 11q-9 1-6-7" fill="none" stroke="#AAAD66" stroke-width="2.4" stroke-linecap="round"/>' +
          '<path d="m76 97 25-63" fill="none" stroke="' + outline + '" stroke-width="9" stroke-linecap="round"/><path d="m76 96 25-62" fill="none" stroke="' +
          vl + '" stroke-width="5" stroke-linecap="round"/><ellipse cx="101" cy="28" rx="12" ry="15" transform="rotate(20 101 28)" fill="' +
          pk + '" stroke="' + outline + '" stroke-width="2.3"/><path d="M27 62q-2-9 6-14" fill="none" stroke="#FFF" stroke-opacity=".6" stroke-width="3" stroke-linecap="round"/>';
        break;
      case 'claves':
        out = '<g transform="rotate(-31 57 60)"><rect x="49" y="15" width="17" height="91" rx="8.5" fill="' +
          vl + '" stroke="' + outline + '" stroke-width="2.4"/><path d="M54 26v65" fill="none" stroke="#FFF" stroke-opacity=".45" stroke-width="2.4" stroke-linecap="round"/><ellipse cx="57.5" cy="22" rx="6" ry="3" fill="#EEE4FF" opacity=".7"/></g>' +
          '<g transform="rotate(31 65 60)"><rect x="56" y="12" width="17" height="91" rx="8.5" fill="' +
          yl + '" stroke="' + outline + '" stroke-width="2.4"/><path d="M61 24v64" fill="none" stroke="#FFF" stroke-opacity=".65" stroke-width="2.4" stroke-linecap="round"/><ellipse cx="64.5" cy="19" rx="6" ry="3" fill="#FFFFEC" opacity=".8"/></g>';
        break;
      case 'castanet':
        out = '<path d="M44 89q-12 17 8 15t25-15" fill="none" stroke="' + violet +
          '" stroke-width="3.5" stroke-linecap="round"/><g transform="rotate(-28 43 56)"><path d="M43 22c-20 0-29 20-24 39 3 14 17 32 24 32s22-18 25-32c5-19-5-39-25-39Z" fill="' +
          vl + '" stroke="' + outline + '" stroke-width="2.4"/><ellipse cx="43" cy="54" rx="18" ry="24" fill="' +
          dk + '"/><path d="M31 38q12-12 24 0" fill="none" stroke="#FFF" stroke-opacity=".5" stroke-width="2.5" stroke-linecap="round"/></g>' +
          '<g transform="rotate(30 81 57)"><path d="M81 22c-20 0-29 20-24 39 3 14 17 32 24 32s22-18 25-32c5-19-5-39-25-39Z" fill="' +
          pk + '" stroke="' + outline + '" stroke-width="2.4"/><path d="M67 41q14-15 28 0m-30 14q16-15 32 0m-29 14q13-13 26 0" fill="none" stroke="#BC5797" stroke-opacity=".65" stroke-width="2" stroke-linecap="round"/></g>';
        break;
      case 'cymbal':
        out = '<g transform="rotate(-22 44 49)"><ellipse cx="44" cy="52" rx="37" ry="22" fill="#B8BD67" stroke="' +
          outline + '" stroke-width="2.3"/><ellipse cx="44" cy="47" rx="37" ry="22" fill="' + yl +
          '" stroke="' + outline + '" stroke-width="2.3"/><ellipse cx="44" cy="47" rx="28" ry="15" fill="none" stroke="#B5BF64" stroke-width="1.4"/>' +
          '<ellipse cx="44" cy="43" rx="12" ry="10" fill="' + yl + '"/><rect x="39" y="28" width="10" height="17" rx="5" fill="' + pk + '" stroke="' + outline + '" stroke-width="1.8"/></g>' +
          '<g transform="rotate(20 80 78)"><ellipse cx="80" cy="80" rx="34" ry="20" fill="#B8BD67" stroke="' +
          outline + '" stroke-width="2.3"/><ellipse cx="80" cy="75" rx="34" ry="20" fill="' + yl +
          '" stroke="' + outline + '" stroke-width="2.3"/><ellipse cx="80" cy="75" rx="25" ry="13" fill="none" stroke="#B5BF64" stroke-width="1.4"/>' +
          '<ellipse cx="80" cy="71" rx="11" ry="9" fill="' + yl + '"/><rect x="75" y="56" width="10" height="16" rx="5" fill="' + mt + '" stroke="' + outline + '" stroke-width="1.8"/></g>';
        break;
      case 'xylophone': {
        out = '<g transform="rotate(-12 60 61)"><rect x="10" y="49" width="102" height="8" rx="4" fill="' +
          dk + '"/><rect x="10" y="79" width="102" height="8" rx="4" fill="' + dk + '"/>';
        const bars = ['pink', 'violet', 'mint', 'yellow', 'pink', 'mint', 'violet'];
        bars.forEach(function (color, i) {
          const x = 13 + i * 14;
          const y = 27 + i * 3.5;
          const height = 71 - i * 7;
          out += '<rect x="' + x + '" y="' + y + '" width="12" height="' + height +
            '" rx="4" fill="' + paint(id, color) + '" stroke="' + outline + '" stroke-width="1.7"/>' +
            '<circle cx="' + (x + 6) + '" cy="' + (y + 8) + '" r="1.8" fill="' + outline +
            '" opacity=".6"/><circle cx="' + (x + 6) + '" cy="' + (y + height - 8) +
            '" r="1.8" fill="' + outline + '" opacity=".6"/>';
        });
        out += '</g><path d="m31 107 47-31m-18 32-29-38" fill="none" stroke="' + outline +
          '" stroke-width="6" stroke-linecap="round"/><path d="m31 107 47-31m-18 32-29-38" fill="none" stroke="' +
          cr + '" stroke-width="3.5" stroke-linecap="round"/><circle cx="79" cy="75" r="7" fill="' +
          pk + '" stroke="' + outline + '" stroke-width="1.8"/><circle cx="30" cy="69" r="7" fill="' +
          mt + '" stroke="' + outline + '" stroke-width="1.8"/>';
        break;
      }
      case 'piano': {
        out = '<path d="M10 45q0-9 9-9h82q9 0 9 9v39q0 10-9 10H19q-9 0-9-10Z" fill="' + vl +
          '" stroke="' + outline + '" stroke-width="2.5"/><path d="M10 80q0 7 9 7h82q9 0 9-7v7q0 8-9 8H19q-9 0-9-8Z" fill="#8570B4"/>' +
          '<rect x="18" y="48" width="84" height="35" rx="3" fill="' + cr + '" stroke="' +
          outline + '" stroke-width="1.8"/>';
        for (let i = 1; i < 7; i++) out += '<path d="M' + (18 + i * 12) + ' 49v33" stroke="#A39AAF" stroke-width="1.3"/>';
        [27, 39, 63, 75, 87].forEach(function (x) {
          out += '<rect x="' + x + '" y="48" width="7" height="23" rx="1.8" fill="' + dk + '"/>';
        });
        out += '<rect x="18" y="40" width="20" height="4" rx="2" fill="' + mint +
          '"/><circle cx="95" cy="42" r="3" fill="' + pink + '"/>';
        break;
      }
      case 'guitar':
        out = '<g transform="rotate(27 62 58)"><path d="M52 43c-12-8-25 1-20 13 3 7-2 12-9 20-17 22 7 41 29 35 22-6 34-31 17-45-8-7-8-11-4-17 4-8-5-15-13-6Z" fill="' +
          pk + '" stroke="' + outline + '" stroke-width="2.4"/><path d="M31 81q-5 13 9 19" fill="none" stroke="#FFF" stroke-width="3" stroke-linecap="round" opacity=".4"/>' +
          '<rect x="49" y="15" width="12" height="60" rx="3" fill="' + vl + '" stroke="' + outline + '" stroke-width="2"/>' +
          '<rect x="45" y="3" width="20" height="23" rx="5" fill="' + mt + '" stroke="' + outline +
          '" stroke-width="2"/><path d="M44 8h-5m5 6h-5m5 6h-5M66 8h5m-5 6h5m-5 6h5" stroke="' +
          outline + '" stroke-width="3" stroke-linecap="round"/><circle cx="53" cy="78" r="12" fill="' +
          yl + '" stroke="' + outline + '" stroke-width="1.7"/><circle cx="53" cy="78" r="8" fill="' +
          dk + '"/><path d="M44 97h21" stroke="' + outline + '" stroke-width="5" stroke-linecap="round"/>' +
          '<path d="M51 10v85m4-85v85m4-85v85" stroke="#F7F6E8" stroke-width=".9" opacity=".9"/>' +
          '<path d="M49 33h12m-12 9h12m-12 9h12m-12 9h12" stroke="' + outline + '" stroke-opacity=".5" stroke-width="1.1"/></g>';
        break;
      case 'flute': {
        out = '<g transform="rotate(54 60 60)"><rect x="52" y="5" width="16" height="109" rx="8" fill="' +
          mt + '" stroke="' + outline + '" stroke-width="2.4"/><rect x="52" y="9" width="16" height="15" rx="3" fill="' +
          vl + '" stroke="' + outline + '" stroke-width="1.7"/><path d="M56 29v70" stroke="#FFFFFF" stroke-opacity=".52" stroke-width="2.4" stroke-linecap="round"/>';
        [38, 50, 62, 74, 86, 98].forEach(function (y) {
          out += '<ellipse cx="61" cy="' + y + '" rx="3.2" ry="3.8" fill="' + dk + '"/>';
        });
        out += '<rect x="57" y="12" width="6" height="8" rx="2" fill="' + dk +
          '"/><path d="M52 28h16m-16 77h16" stroke="' + outline + '" stroke-width="1.8"/></g>';
        break;
      }
      case 'trumpet':
        out = '<path d="M32 53h47v22q0 13-13 13H30Q16 88 16 74V63q0-10 16-10Z" fill="none" stroke="' +
          outline + '" stroke-width="13" stroke-linecap="round"/><path d="M32 53h47v22q0 13-13 13H30Q16 88 16 74V63q0-10 16-10Z" fill="none" stroke="' +
          mt + '" stroke-width="8" stroke-linecap="round"/><path d="M8 45h72" stroke="' + outline +
          '" stroke-width="13" stroke-linecap="round"/><path d="M8 45h72" stroke="' + yl +
          '" stroke-width="8" stroke-linecap="round"/><path d="M76 38q17-3 29-17v49Q93 57 76 53Z" fill="' +
          yl + '" stroke="' + outline + '" stroke-width="2.5"/><ellipse cx="105" cy="45.5" rx="10" ry="25" fill="' +
          yl + '" stroke="' + outline + '" stroke-width="2.5"/><ellipse cx="106" cy="45.5" rx="5.6" ry="17" fill="' +
          dk + '"/><path d="M35 64V34m14 30V34m14 30V34" stroke="' + outline + '" stroke-width="8" stroke-linecap="round"/>' +
          '<path d="M35 63V34m14 29V34m14 29V34" stroke="' + vl + '" stroke-width="4.5" stroke-linecap="round"/>' +
          '<path d="M30 30h10m4 0h10m4 0h10" stroke="' + pink +
          '" stroke-width="6" stroke-linecap="round"/><rect x="4" y="37" width="8" height="16" rx="3" fill="' +
          vl + '" stroke="' + outline + '" stroke-width="1.8"/>';
        break;
      case 'ukulele':
        out = '<g transform="rotate(-22 60 61)"><path d="M58 48c-18-14-32 2-24 17-17 11-21 27-6 38 15 12 43 6 49-10 5-13-3-22-12-29 9-12 5-24-7-16Z" fill="' +
          yl + '" stroke="' + outline + '" stroke-width="2.4"/><path d="M31 85q-1 11 10 15" fill="none" stroke="#FFF" stroke-opacity=".65" stroke-width="3" stroke-linecap="round"/>' +
          '<rect x="51" y="22" width="12" height="49" rx="3" fill="' + vl + '" stroke="' + outline +
          '" stroke-width="1.9"/><rect x="47" y="7" width="20" height="24" rx="6" fill="' + pk +
          '" stroke="' + outline + '" stroke-width="2"/><path d="M46 14h-5m5 9h-5m27-9h5m-5 9h5" stroke="' +
          outline + '" stroke-width="3.2" stroke-linecap="round"/><circle cx="56" cy="78" r="10" fill="' +
          vl + '" stroke="' + outline + '" stroke-width="1.6"/><circle cx="56" cy="78" r="6.5" fill="' +
          dk + '"/><path d="M45 94h22" stroke="' + outline + '" stroke-width="4.5" stroke-linecap="round"/>' +
          '<path d="M53 13v79m3-79v79m3-79v79m3-79v79" stroke="#F9F7EA" stroke-width=".8"/><path d="M51 35h12m-12 9h12m-12 9h12" stroke="' +
          outline + '" stroke-width="1.1" stroke-opacity=".5"/></g>';
        break;
      default:
        return instrumentShape('maraca', id);
    }
    return out;
  }

  S.instrument = function (name, size) {
    const id = nextId('instrument');
    return svg(gradients(id) + '<ellipse cx="60" cy="108" rx="37" ry="5" fill="#151329" opacity=".2"/>' +
      '<g stroke-linejoin="round" stroke-linecap="round">' + instrumentShape(name, id) + '</g>',
      numericSize(size, 72), '0 0 120 120', 'sl-instrument');
  };

  function platform(id, accent) {
    return '<ellipse cx="160" cy="253" rx="111" ry="15" fill="#0B091C" opacity=".29"/>' +
      '<path d="M51 216c0-17 49-31 109-31s109 14 109 31v17c0 18-49 32-109 32S51 251 51 233Z" fill="' +
      paint(id, 'platform') + '" stroke="#74618E" stroke-width="1.3"/>' +
      '<ellipse cx="160" cy="215" rx="109" ry="31" fill="#4A3B63" stroke="#817096" stroke-width="1.4"/>' +
      '<ellipse cx="160" cy="214" rx="96" ry="23.5" fill="none" stroke="' + accent + '" stroke-width="1.5" opacity=".38"/>' +
      '<path d="M70 241q90 32 180 0" fill="none" stroke="' + accent + '" stroke-width="2.5" stroke-linecap="round" opacity=".68"/>' +
      '<ellipse cx="160" cy="224" rx="64" ry="12" fill="#151329" opacity=".25"/>';
  }

  function tinySpeaker(id, x, y, width, height, accent, mapMode) {
    return '<g transform="translate(' + x + ' ' + y + ')"><rect x="3" y="4" width="' + width +
      '" height="' + height + '" rx="9" fill="#261E3A"/><rect width="' + width + '" height="' +
      height + '" rx="9" fill="' + paint(id, 'ink') + '" stroke="#817099" stroke-width="1.5"/>' +
      '<circle cx="' + width / 2 + '" cy="' + height * .31 + '" r="' + width * .16 + '" fill="#191429" stroke="' +
      accent + '" stroke-width="2"/><circle cx="' + width / 2 + '" cy="' + height * .7 + '" r="' +
      width * .31 + '" fill="#191429" stroke="#695675" stroke-width="2"/><circle' + (mapMode ? ' class="sl-map-indicator"' : '') + ' cx="' +
      width / 2 + '" cy="' + height * .7 + '" r="' + width * .13 + '" fill="' + accent + '" opacity=".73"/></g>';
  }

  function lyricsArt(id, mapMode) {
    return mapPartStart('lyrics','cable',mapMode) + '<path d="M82 185q-13 28 11 34t31-15" fill="none" stroke="#2D2543" stroke-width="5" stroke-linecap="round"/>' + mapPartEnd(mapMode) +
      mapPartStart('lyrics','speaker',mapMode) + tinySpeaker(id, 214, 146, 39, 65, mint, mapMode) + mapPartEnd(mapMode) +
      mapPartStart('lyrics','microphone',mapMode) + '<g transform="rotate(-9 151 116)"><ellipse cx="151" cy="212" rx="43" ry="11" fill="' + paint(id, 'pink') +
      '" stroke="' + outline + '" stroke-width="2"/><ellipse cx="151" cy="208" rx="37" ry="8" fill="#FFB1E7"/>' +
      '<rect x="146" y="134" width="11" height="70" rx="5.5" fill="' + paint(id, 'violet') +
      '" stroke="' + outline + '" stroke-width="2"/><path d="M119 94v27c0 38 66 38 66 0V94" fill="none" stroke="' +
      outline + '" stroke-width="13" stroke-linecap="round"/><path d="M119 94v27c0 38 66 38 66 0V94" fill="none" stroke="' +
      paint(id, 'violet') + '" stroke-width="8" stroke-linecap="round"/><circle cx="119" cy="99" r="5" fill="' +
      yellow + '"/><circle cx="185" cy="99" r="5" fill="' + yellow + '"/>' +
      '<rect x="127" y="33" width="50" height="97" rx="25" fill="' + paint(id, 'mint') + '" stroke="' +
      outline + '" stroke-width="2.2"/><path d="M137 42q-8 7-8 21v42" fill="none" stroke="#FFF" stroke-opacity=".63" stroke-width="3" stroke-linecap="round"/>' +
      '<path d="M137 59h29m-32 12h34m-34 12h34m-34 12h34m-30 12h26" stroke="#347D7D" stroke-width="4.4" stroke-linecap="round" opacity=".73"/>' +
      '<rect x="147" y="114" width="10" height="5" rx="2.5" fill="#357877" opacity=".65"/></g>' + mapPartEnd(mapMode) +
      mapPartStart('lyrics','bubble',mapMode) + '<g transform="translate(204 65) rotate(7)"><path d="M0 9a9 9 0 0 1 9-9h45a9 9 0 0 1 9 9v24a9 9 0 0 1-9 9H23L10 53l2-11H9a9 9 0 0 1-9-9Z" fill="' +
      paint(id, 'cream') + '" stroke="#9D88AF" stroke-width="1.5"/><path d="M13 14h34m-34 11h25" stroke="#A995BD" stroke-width="4" stroke-linecap="round"/></g>' + mapPartEnd(mapMode) +
      mapPartStart('lyrics','note',mapMode) + (mapMode ? '<g class="sl-map-lyric-note">' : '') + littleNote(66, 94, .86, pink, -17) + (mapMode ? '</g>' : '') + mapPartEnd(mapMode) + mapPartStart('lyrics','spark',mapMode) + sparkle(92, 53, 8, yellow) + mapPartEnd(mapMode) + mapPartStart('lyrics','smallSpark',mapMode) + sparkle(235, 123, 5, violet) + mapPartEnd(mapMode) +
      mapPartStart('lyrics','dot',mapMode) + '<circle cx="77" cy="159" r="4" fill="' + mint + '" opacity=".7"/>' + mapPartEnd(mapMode);
  }

  function drumCylinder(id, x, y, w, h, color) {
    return '<g transform="translate(' + x + ' ' + y + ')"><path d="M0 9v' + h + 'c0 17 ' +
      w + ' 17 ' + w + ' 0V9Z" fill="' + paint(id, color) + '" stroke="' + outline +
      '" stroke-width="2"/><path d="M4 ' + (h + 2) + 'q' + (w / 2 - 4) + ' 12 ' +
      (w - 8) + ' 0" fill="none" stroke="#FFFFFF" stroke-opacity=".28" stroke-width="2"/>' +
      '<ellipse cx="' + w / 2 + '" cy="9" rx="' + w / 2 + '" ry="11" fill="' + paint(id, 'cream') +
      '" stroke="' + outline + '" stroke-width="2.5"/><ellipse cx="' + w / 2 + '" cy="9" rx="' +
      (w / 2 - 5) + '" ry="7" fill="none" stroke="#BDB5C8" stroke-width="1"/></g>';
  }

  function composerArt(id, mapMode) {
    return mapPartStart('composer','kit',mapMode) + '<path d="M90 105v104m0-12-21 17m21-17 19 15m124-71v71m0-9-16 13m16-13 14 12" stroke="#AAA0C0" stroke-width="4" stroke-linecap="round"/>' +
      '<ellipse cx="91" cy="111" rx="39" ry="10" fill="' + paint(id, 'yellow') + '" stroke="' + outline +
      '" stroke-width="2"/><ellipse cx="91" cy="109" rx="9" ry="5" fill="#FCFFD5"/><path d="M91 101v8" stroke="' +
      outline + '" stroke-width="3" stroke-linecap="round"/><ellipse cx="232" cy="142" rx="27" ry="8" fill="' +
      paint(id, 'yellow') + '" stroke="' + outline + '" stroke-width="2"/>' +
      '<path d="M135 122v47m42-53v50" stroke="#B7AACD" stroke-width="5" stroke-linecap="round"/>' +
      mapPartStart('composer','mintTom',mapMode) + drumCylinder(id, 106, 95, 49, 29, 'mint') + mapPartEnd(mapMode) + mapPartStart('composer','pinkTom',mapMode) + drumCylinder(id, 159, 84, 49, 33, 'pink') + mapPartEnd(mapMode) +
      mapPartStart('composer','violetTom',mapMode) + drumCylinder(id, 207, 151, 39, 25, 'violet') + mapPartEnd(mapMode) +
      '<path d="m126 213-8 17m71-17 8 17" stroke="#C0B4D8" stroke-width="5" stroke-linecap="round"/>' +
      '<ellipse cx="160" cy="186" rx="49" ry="48" fill="#8D79B2" stroke="' + outline +
      '" stroke-width="2.4"/><circle cx="154" cy="184" r="46" fill="' + paint(id, 'mint') + '" stroke="' +
      outline + '" stroke-width="2.4"/><circle cx="154" cy="184" r="38" fill="' + paint(id, 'pink') +
      '" stroke="' + outline + '" stroke-width="2"/><circle cx="154" cy="184" r="29" fill="none" stroke="#FFBCE8" stroke-width="2" opacity=".63"/>' +
      sparkle(154, 184, 17, '#FFE0F5') +
      '<path d="M118 170q-4 16 3 28" fill="none" stroke="#EEFFF9" stroke-width="3" stroke-linecap="round" opacity=".7"/>' +
      '<g fill="#FFF5F8" stroke="' + outline + '" stroke-width="1.2"><circle cx="154" cy="143" r="3"/><circle cx="113" cy="184" r="3"/><circle cx="195" cy="184" r="3"/><circle cx="154" cy="225" r="3"/></g>' +
      mapPartStart('composer','sticks',mapMode) + (mapMode ? '<g class="sl-map-drumsticks">' : '') + '<path d="m112 59 58 33m22-46-49 49" stroke="' + outline + '" stroke-width="9" stroke-linecap="round"/><path d="m112 58 58 33m22-46-49 49" stroke="' +
      yellow + '" stroke-width="5" stroke-linecap="round"/><ellipse cx="111" cy="58" rx="9" ry="5" transform="rotate(30 111 58)" fill="' +
      pink + '"/><ellipse cx="192" cy="46" rx="9" ry="5" transform="rotate(-46 192 46)" fill="' + mint + '"/>' + (mapMode ? '</g>' : '') + mapPartEnd(mapMode) +
      sparkle(70, 62, 7, violet) + sparkle(246, 98, 9, pink) + littleNote(220, 42, .58, mint, 12) + mapPartEnd(mapMode);
  }

  function echoArt(id, mapMode) {
    return (mapMode ? '' : '<ellipse cx="161" cy="157" rx="92" ry="37" transform="rotate(-23 161 157)" fill="none" stroke="#B5A4FC" stroke-width="2" stroke-dasharray="3 8" opacity=".58"/>') +
      mapPartStart('echo','note',mapMode) + '<g transform="rotate(8 174 129)">' + (mapMode ? '<g class="sl-map-echo-note">' : '') + '<path d="M170 59v118" stroke="' + outline +
      '" stroke-width="19" stroke-linecap="round"/><path d="M170 59v118" stroke="' + paint(id, 'violet') +
      '" stroke-width="14" stroke-linecap="round"/><path d="M170 61c19 4 43 18 44 42 0 14-7 21-16 25 5-21-8-35-28-39Z" fill="' +
      paint(id, 'mint') + '" stroke="' + outline + '" stroke-width="2.2"/><path d="M181 71q20 11 24 28" fill="none" stroke="#E5FFF7" stroke-width="3" stroke-linecap="round" opacity=".6"/>' +
      '<ellipse cx="145" cy="180" rx="34" ry="24" transform="rotate(-20 145 180)" fill="#C53A9C"/><ellipse cx="143" cy="175" rx="34" ry="24" transform="rotate(-20 143 175)" fill="' +
      paint(id, 'pink') + '" stroke="' + outline + '" stroke-width="2.1"/><path d="M122 166q14-12 28-8" fill="none" stroke="#FFE0F4" stroke-width="3.4" stroke-linecap="round" opacity=".7"/>' + (mapMode ? '</g>' : '') + '</g>' + mapPartEnd(mapMode) +
      mapPartStart('echo','wand',mapMode) + '<g transform="rotate(35 104 150)"><rect x="96" y="104" width="16" height="121" rx="8" fill="' +
      outline + '"/><rect x="97.5" y="105" width="13" height="117" rx="6.5" fill="' +
      paint(id, 'violet') + '"/><path d="M98 187h12m-12 8h12" stroke="' + pink +
      '" stroke-width="5"/><path d="m104 80 7 17 18 1-14 12 4 18-15-9-15 9 4-18-14-12 18-1Z" fill="' +
      paint(id, 'yellow') + '" stroke="' + outline + '" stroke-width="2"/><path d="m104 86 3 12 11 2" fill="none" stroke="#FFF" stroke-width="2.4" stroke-linecap="round" opacity=".7"/></g>' + mapPartEnd(mapMode) +
      '<circle cx="239" cy="167" r="8" fill="' + paint(id, 'mint') + '"/><circle cx="103" cy="51" r="4.5" fill="' +
      pink + '"/>' + sparkle(223, 59, 13, yellow) + sparkle(252, 110, 7, pink) +
      sparkle(73, 134, 6, mint) + sparkle(207, 203, 8, violet) +
      '<path d="m239 52 8-8m-5 23 12 1" stroke="#B5A4FC" stroke-width="2.5" stroke-linecap="round" opacity=".7"/>';
  }

  function starArt(id, mapMode) {
    let out = mapPartStart('star','leftSpeaker',mapMode) + tinySpeaker(id, 59, 132, 38, 73, pink) + mapPartEnd(mapMode) + mapPartStart('star','rightSpeaker',mapMode) + tinySpeaker(id, 231, 126, 37, 76, mint) + mapPartEnd(mapMode);
    out += mapPartStart('star','equalizer',mapMode) + '<g opacity=".7"><rect x="95" y="94" width="8" height="46" rx="4" fill="' + mint +
      '"/><rect x="107" y="78" width="8" height="64" rx="4" fill="' + violet +
      '"/><rect x="212" y="90" width="8" height="50" rx="4" fill="' + pink +
      '"/><rect x="224" y="72" width="8" height="67" rx="4" fill="' + yellow + '"/></g>' + mapPartEnd(mapMode) +
      mapPartStart('star','record',mapMode) + '<g transform="rotate(-12 162 101)"><circle cx="165" cy="104" r="57" fill="#110E23"/><circle cx="161" cy="99" r="57" fill="' +
      paint(id, 'ink') + '" stroke="#BCAADE" stroke-width="1.8"/><circle cx="161" cy="99" r="48" fill="none" stroke="#75628F" stroke-width="1" opacity=".7"/>' +
      '<circle cx="161" cy="99" r="42" fill="none" stroke="#75628F" stroke-width="1" opacity=".65"/><circle cx="161" cy="99" r="36" fill="none" stroke="#75628F" stroke-width="1" opacity=".6"/>' +
      '<path d="M119 68q19-25 45-21l-3 22q-15-2-25 13Z" fill="#B9ACDD" opacity=".17"/><path d="M181 122q14-11 16-23l20 1q-3 21-24 38Z" fill="#C7B8E8" opacity=".12"/>' +
      '<circle cx="161" cy="99" r="22" fill="' + paint(id, 'pink') + '" stroke="#E4B1E7" stroke-width="1.2"/><circle cx="161" cy="99" r="12" fill="' +
      paint(id, 'yellow') + '"/><circle cx="161" cy="99" r="4" fill="#342441"/></g>' + mapPartEnd(mapMode) +
      mapPartStart('star','keyboard',mapMode) + '<g transform="rotate(-7 158 195)"><path d="M75 162h171q8 0 8 8v43q0 10-8 10H75q-8 0-8-10v-43q0-8 8-8Z" fill="' +
      paint(id, 'violet') + '" stroke="' + outline + '" stroke-width="2.4"/><path d="M67 210q0 7 8 7h171q8 0 8-7v6q0 10-8 10H75q-8 0-8-10Z" fill="#746099"/>' +
      '<rect x="112" y="178" width="131" height="34" rx="3" fill="' + paint(id, 'cream') + '" stroke="' +
      outline + '" stroke-width="1.6"/>';
    for (let i = 1; i < 11; i++) {
      out += '<path d="M' + (112 + i * 11.9) + ' 179v32" stroke="#A296AD" stroke-width="1.1"/>';
    }
    [120, 132, 156, 168, 180, 203, 215, 227].forEach(function (x) {
      out += '<rect x="' + x + '" y="178" width="7" height="22" rx="1.6" fill="' + paint(id, 'ink') + '"/>';
    });
    out += '<rect x="78" y="175" width="11" height="11" rx="3" fill="' + pink +
      '"/><rect x="94" y="175" width="11" height="11" rx="3" fill="' + mint +
      '"/><rect x="78" y="191" width="11" height="11" rx="3" fill="' + yellow +
      '"/><rect x="94" y="191" width="11" height="11" rx="3" fill="#EFE6FF"/>' +
      '<path d="M113 171h34" stroke="#EDFF89" stroke-width="3" stroke-linecap="round"/><circle cx="232" cy="170" r="3" fill="' +
      pink + '"/></g>' + mapPartEnd(mapMode) + mapPartStart('star','leftSpark',mapMode) + sparkle(80, 60, 9, mint) + mapPartEnd(mapMode) + mapPartStart('star','rightSpark',mapMode) + sparkle(252, 74, 11, yellow) + mapPartEnd(mapMode) +
      mapPartStart('star','note',mapMode) + littleNote(57, 87, .58, pink, -12) + mapPartEnd(mapMode);
    return out;
  }

  S.stageArt = function (stage, size, options) {
    const id = nextId('stage');
    const key = ['lyrics', 'composer', 'echo', 'star'].indexOf(stage) >= 0 ? stage : 'lyrics';
    const colors = { lyrics: mint, composer: yellow, echo: pink, star: violet };
    const scenes = { lyrics: lyricsArt, composer: composerArt, echo: echoArt, star: starArt };
    const mapMode = !!(options && options.map);
    let out = gradients(id);
    if (mapMode) {
      /* The island draws the inset stage floor; the fixed offset places the devices on it. */
      out += '<g stroke-linecap="round" stroke-linejoin="round"><g class="sl-map-object-offset" transform="translate(0 20)"><g class="sl-stage-object">' + scenes[key](id, true) + '</g></g></g>';
    } else {
      out += '<ellipse cx="160" cy="141" rx="140" ry="128" fill="' + paint(id, 'halo') + '"/>';
      out += '<g stroke-linecap="round" stroke-linejoin="round"><g class="sl-stage-platform">' + platform(id, colors[key]) + '</g>';
      out += '<g class="sl-stage-object">' + scenes[key](id) + '</g></g>';
    }
    return svg(out, numericSize(size, 240), '0 0 320 280', 'sl-stage-art' + (mapMode ? ' sl-stage-art-map' : ''));
  };
})();
