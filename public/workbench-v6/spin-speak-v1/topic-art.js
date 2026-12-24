// Shared by the activity library and the parent workshop. The activity type
// determines the poster, while only lesson content determines this illustration.
(() => {
  const face = (x,y,shirt,scale=1) => `<g transform="translate(${x} ${y}) scale(${scale})">
    <path d="M-12 16q0-13 12-13t12 13Z" fill="${shirt}"/>
    <circle r="10" fill="#ffdbad"/><path d="M-10 -1a10 10 0 0 1 20 0Q2-3 1-7Q-2-2-10-1" fill="#775053"/>
    <path d="M-4 1v1m8-1v1M-2 5q2 2 4 0" fill="none"/></g>`;
  const topics = [
    [/\b(famil(?:y|ies)|parents?|dad(?:dy)?|mum(?:my)?|mom(?:my)?|(?:grand)?(?:ma|pa|father|mother)|sisters?|brothers?)\b|家庭|家人|我家|爸爸|妈妈|祖父母/i, '#ffead9',
      face(19,25,'#7ec4ec')+face(45,25,'#ffa292')+face(32,39,'#ffdb65',.86)],
    [/\b(friends?|classmates?|hello|introductions?|myself|feelings?|happy|emotions?)\b|朋友|同学|问候|情绪|自我介绍/i,'#ffe4ea',
      face(19,31,'#ffb050',1.13)+face(45,31,'#91d8c0',1.13)+'<path fill="#ff7d91" d="M32 18C15 8 30 3 32 10C35 3 49 8 32 18Z"/>'],
    [/\b(animals?|pets?|zoo|cats?|dogs?|rabbits?|pupp(?:y|ies)|kittens?|wildlife|farm)\b|动物|宠物|猫|狗|农场/i,'#e3f5e4',
      '<path fill="#ffc472" d="M12 31L14 11 26 20Q32 18 38 20L50 11 52 31Q58 51 32 52T12 31Z"/><path fill="none" d="M23 31v3m18-3v3M29 37h6l-3 3Zm3 3q-4 6-7 1m7-1q4 6 7 1M17 36l-10-2m10 6H7m40-4 10-2m-10 6h10"/>'],
    [/\b(food|meals?|fruits?|vegetables?|apples?|picnics?|breakfast|lunch|dinner|eat|cook(?:ing)?|hungry|drinks?)\b|食物|美食|餐|水果|饮食|烹饪/i,'#fff1cf',
      '<path fill="#ff8477" d="M32 22C3 7 7 59 32 51C57 59 61 7 32 22Z"/><path d="M32 22Q29 7 46 9Q44 19 32 18L25 10" fill="#81cc83"/><path stroke="white" stroke-width="4" d="M19 32q0-4 3-5"/>'],
    [/\b(sports?|football|soccer|basketball|tennis|games?|exercise|swim(?:ming)?|running|playground)\b|体育|运动|球|跑步/i,'#e5edff',
      '<circle cx="32" cy="32" r="22" fill="#ffad54"/><path d="M16 17l32 30M17 48l30-32M10 31q19 3 23 23M31 10q4 19 23 23" fill="none"/>'],
    [/\b(weather|seasons?|sun(?:ny)?|rain(?:y)?|spring|summer|winter|autumn|nature|garden|plants?|flowers?|park|trees?)\b|天气|季节|自然|植物|公园|花园/i,'#dff3ff',
      '<circle cx="24" cy="24" r="12" fill="#ffd860"/><path d="M24 5v3M5 24h3m32 0h3M11 11l2 2m22 0 2-2"/><path d="M22 48a9 9 0 1 1 0-18 13 13 0 0 1 25 3 8 8 0 0 1 0 16Z" fill="white"/>'],
    [/\b(transport(?:ation)?|cars?|trains?|bus(?:es)?|travel|trips?|holidays?|city|traffic|bikes?)\b|出行|旅行|交通|汽车|城市/i,'#ddf7f2',
      '<path d="M10 42V30l9-13h26l9 13v12Z" fill="#ffc754"/><path d="M16 29l6-9h20l6 9ZM32 20v9" fill="#d4f1ff"/><circle cx="20" cy="43" r="5" fill="#9488d9"/><circle cx="44" cy="43" r="5" fill="#9488d9"/>'],
    [/\b(house|home|rooms?|bedroom|kitchen|living room|neighbou?rhood)\b|房间|房子|我的家|社区/i,'#e0f3ea',
      '<path d="M15 27v24h34V27" fill="#ffdd9f"/><path d="M7 29 32 8 57 29Z" fill="#ff9182"/><path fill="#92ccff" d="M26 51V35h12v16Z"/>'],
    [/\b(music|songs?|sing(?:ing)?|danc(?:e|ing)|hobbies|hobby|art|colou?rs?|paint(?:ing)?)\b|歌曲|唱歌|音乐|爱好|艺术|颜色/i,'#f1e6ff',
      '<path fill="#ffdb83" d="M49 37V10L24 16v26-18l25-6"/><ellipse fill="#f693ad" cx="17" cy="45" rx="8" ry="6"/><ellipse fill="#85c6fd" cx="42" cy="39" rx="8" ry="6"/>'],
    [/\b(weekends?|weeks?|months?|days?|monday|tuesday|wednesday|thursday|friday|saturday|sunday|routines?|time|daily)\b|周末|星期|时间|日常|月份/i,'#e7f3ff',
      '<rect x="11" y="15" width="42" height="36" rx="6" fill="white"/><path fill="#fc9d88" d="M11 25v-4q0-6 6-6h30q6 0 6 6v4Z"/><path d="M21 11v8m22-8v8"/><path fill="#ffdb66" d="M32 29l3 5 6 1-4 5 1 6-6-3-6 3 1-6-4-5 6-1Z"/>'],
    [/\b(birthdays?|gifts?|parties|party|festivals?|christmas|celebrations?)\b|生日|节日|派对|礼物|庆祝/i,'#fff0d6',
      '<path d="M15 28h34v23H15Z" fill="#ff9eab"/><path fill="#ffdb6b" d="M11 21h42v11H11ZM28 21h8v30h-8ZM32 21C7 23 19-2 32 21 45-2 57 23 32 21Z"/>'],
    [/\b(ocean|sea|beach|fish|dolphins?|whales?|water|underwater)\b|海洋|海边|鱼|水下/i,'#d9f5ff',
      '<path d="M46 32Q25 8 10 32q15 24 36 0l9 10V22Z" fill="#85bafa"/><circle fill="#473859" cx="20" cy="31" r="2"/><circle cx="19" cy="15" r="4" fill="white"/><path fill="none" d="M30 23q-6 9 0 18"/>'],
    [/./,'#ebe9ff','<path fill="#fff" d="M32 20Q21 12 9 16v31q12-4 23 3 11-7 23-3V16q-12-4-23 4v30"/><path stroke="#8e84d5" d="M16 25l9 2m-9 6 9 2m14-8 9-2m-9 10 9-2"/>'],
  ];
  const images = topics.map(([,bg,drawing]) => 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="31" fill="${bg}"/><g stroke="#473859" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${drawing}</g></svg>`
  ));
  window.WBSpeakingTopic = (...fields) => {
    for (const field of fields) {
      const index = topics.findIndex(([pattern], i) => i < topics.length-1 && pattern.test(field || ''));
      if (index >= 0) return images[index];
    }
    return images.at(-1);
  };
})();
