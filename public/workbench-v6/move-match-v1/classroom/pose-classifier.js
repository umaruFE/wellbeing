/* Geometric pose checks shared by classroom play and practice.
   MediaPipe indexes are anatomical left/right, before the preview is mirrored.
   x is normalized by image width and y by height: pass the video aspect ratio. */
(function (root) {
  'use strict';

  const I = { ls: 11, rs: 12, le: 13, re: 14, lw: 15, rw: 16, lh: 23, rh: 24, lk: 25, rk: 26, la: 27, ra: 28 };
  const handPoints = { l: [17, 19, 21], r: [18, 20, 22] };
  const actions = new Set(['left', 'right', 'both', 'squat', 'clap', 'legLift', 'balance']);
  const result = (status, message) => ({ matched: status === 'matched', status, message });
  const missing = message => result('missing', message);
  const adjust = message => result('adjust', message);
  const matched = () => result('matched', '动作正确，请保持一下。');

  function evaluate(landmarks, { gesture, seated = false, aspectRatio = 1 } = {}) {
    if (!actions.has(gesture)) return adjust('请先选择要测试的动作。');
    if (!Array.isArray(landmarks) || landmarks.length < 33) return missing('请站到摄像头前，让身体进入画面。');
    const aspect = Number.isFinite(aspectRatio) && aspectRatio > 0 ? aspectRatio : 1;
    const reliable = (index, confidence) => {
      const p = landmarks[index];
      return p && Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1 &&
        Number.isFinite(p.visibility) && p.visibility >= confidence &&
        (p.presence === undefined || (Number.isFinite(p.presence) && p.presence >= confidence));
    };
    const visible = index => reliable(index, 0.42);
    const has = names => names.every(name => visible(I[name]));
    if (!has(['ls', 'rs'])) return missing('请面向摄像头，让双肩完整进入画面。');
    const p = Object.fromEntries(Object.entries(I).map(([name, index]) => [name, landmarks[index]]));
    const delta = (a, b) => ({ x: (a.x - b.x) * aspect, y: a.y - b.y });
    const length = v => Math.hypot(v.x, v.y);
    const distance = (a, b) => length(delta(a, b));
    const width = distance(p.ls, p.rs);
    if (width < 0.05) return missing('请靠近一些，并面向摄像头露出双肩。');
    const angle = (a, b, c) => {
      const u = delta(a, b), v = delta(c, b), denominator = length(u) * length(v);
      if (denominator < 0.00001) return NaN;
      return Math.acos(Math.max(-1, Math.min(1, (u.x * v.x + u.y * v.y) / denominator))) * 180 / Math.PI;
    };
    const upperBody = () => has(['le', 're', 'lw', 'rw']);
    const armsMissing = () => missing('请让双肩、手肘和双手完整进入画面。');
    function observeArm(side) {
      const wrist = p[side + 'w'], shoulder = p[side + 's'], elbow = p[side + 'e'];
      const raisedY = shoulder.y - width * .14;
      if (visible(I[side + 'w'])) {
        const state = wrist.y < raisedY ? 'raised' : wrist.y > shoulder.y + width * .06 ? 'lowered' : 'level';
        return { state, hand: wrist };
      }
      // Pose also tracks the thumb, index and little finger. Two nearby points
      // can locate the hand when the wrist is hidden by a sleeve or the frame.
      const fingers = handPoints[side].filter(visible).map(i => landmarks[i]);
      for (let i = 0; i < fingers.length; i++) {
        const peer = fingers.slice(i + 1).find(pt => distance(pt, fingers[i]) < width * .5);
        if (!peer) continue;
        const hand = { x: (fingers[i].x + peer.x) / 2, y: (fingers[i].y + peer.y) / 2 };
        if (hand.y < shoulder.y - width * .23) return { state: 'raised', hand };
        if (hand.y > shoulder.y + width * .16) return { state: 'lowered', hand };
      }
      if (visible(I[side + 'e'])) {
        // A clearly elevated upper arm is itself a visible raise, including
        // when the entire hand is beyond the top or side of a laptop camera.
        if (elbow.y < shoulder.y - width * .23) return { state: 'raised' };
        if (elbow.y < raisedY && Number.isFinite(wrist?.y) && wrist.y < elbow.y) return { state: 'raised' };
        if (elbow.y > shoulder.y + width * .3 && wrist?.y >= elbow.y) return { state: 'lowered' };
      }
      return { state: 'unknown' };
    }

    if (gesture === 'left' || gesture === 'right' || gesture === 'both') {
      // Used only to break a tie with a squat. Hands held near the face for
      // balance are a different signal from a hand extended above the head.
      const overhead = (arm, side) => (arm.hand || p[side + 'e']).y < p[side + 's'].y - width * .85;
      if (gesture === 'both') {
        const left = observeArm('l'), right = observeArm('r');
        if (left.state === 'unknown' || right.state === 'unknown') return missing('双手举到肩膀上方，停半秒。');
        if (left.state !== 'raised' || right.state !== 'raised') return adjust('请把两只手都举到肩膀上方。');
        return { ...matched(), overhead: overhead(left, 'l') || overhead(right, 'r') };
      }
      const side = gesture === 'left' ? 'l' : 'r', other = side === 'l' ? 'r' : 'l';
      const arm = observeArm(side), active = arm.state, resting = observeArm(other).state;
      if (active === 'unknown') return missing(gesture === 'left' ? '左手举到肩膀上方，停半秒。' : '右手举到肩膀上方，停半秒。');
      if (active !== 'raised') return adjust(gesture === 'left' ? '请举起自己的左手，超过肩膀。' : '请举起自己的右手，超过肩膀。');
      // Score the side we can see. A resting arm often falls below a desk camera.
      if (resting === 'raised' || resting === 'level') return adjust(gesture === 'left' ? '左手保持举起，请放下右手。' : '右手保持举起，请放下左手。');
      return { ...matched(), overhead: overhead(arm, side) };
    }

    if (gesture === 'clap') {
      if (!has(['lw','rw'])) return missing('请让双肩和胸前的双手进入画面。');
      const shoulderY = (p.ls.y + p.rs.y) / 2, handY = (p.lw.y + p.rw.y) / 2;
      const centerX = (p.ls.x + p.rs.x) / 2;
      if (distance(p.lw, p.rw) <= width * 0.42 && handY >= shoulderY - width * .08 && handY < shoulderY + width * .85 &&
          Math.abs(((p.lw.x + p.rw.x) / 2 - centerX) * aspect) < width * 0.48) return matched();
      return adjust('请在胸前合掌，停半秒。');
    }

    if (Math.abs(p.ls.y - p.rs.y) > width * 0.6) return adjust('请保持身体直立、双肩平稳。');
    if (gesture === 'legLift') {
      if (!has(['lh', 'rh', 'lk', 'rk'])) return missing('请让腰部和两个膝盖进入画面。');
      // Compare each knee to its own hip so a tilted pelvis alone cannot count as a lift.
      const heightDifference = joint =>
        ((p['r' + joint].y - p.rh.y) - (p['l' + joint].y - p.lh.y)) / width;
      const knees = heightDifference('k');
      if (Math.abs(knees) >= .26) return { ...matched(), side: knees > 0 ? 'left' : 'right' };
      const ankles = !seated && has(['la', 'ra']) ? heightDifference('a') : 0;
      if (Math.abs(ankles) >= .34) {
        const side = ankles > 0 ? 'l' : 'r';
        if (angle(p[side + 'h'], p[side + 'k'], p[side + 'a']) < 150)
          return { ...matched(), side: ankles > 0 ? 'left' : 'right' };
      }
      return { ...adjust('请提起左腿或右腿。'), neutral: Math.abs(knees) < .15 && Math.abs(ankles) < .18 };
    }
    if (gesture === 'balance' && seated) {
      if (!upperBody()) return armsMissing();
      const side = Math.sign(p.ls.x - p.rs.x);
      const horizontal = (s, e, w, sign) => (w.x - s.x) * aspect * sign > width * 0.5 &&
        Math.abs(w.y - s.y) < width * 0.25 && Math.abs(e.y - s.y) < width * 0.25 && angle(s, e, w) > 150;
      return horizontal(p.ls, p.le, p.lw, side) && horizontal(p.rs, p.re, p.rw, -side) ? matched() : adjust('请将双臂向两侧平举，伸直手肘。');
    }

    if (gesture === 'squat' && seated) {
      if (!has(['lw', 'rw', 'lh', 'rh', 'lk', 'rk'])) return missing('请让腰部、双手和膝盖完整进入画面。');
      const onThigh = (w, hip, knee) => {
        const v = delta(knee, hip), hand = delta(w, hip), squared = v.x * v.x + v.y * v.y;
        if (squared < width * width * 0.06) return false;
        const along = (hand.x * v.x + hand.y * v.y) / squared;
        const near = length({ x: hand.x - v.x * along, y: hand.y - v.y * along });
        return along >= 0.15 && along <= 1.2 && near < width * 0.28 && w.y > hip.y - width * 0.08;
      };
      return onThigh(p.lw, p.lh, p.lk) && onThigh(p.rw, p.rh, p.rk) ? matched() : adjust('请坐稳，将双手放在自己的大腿上。');
    }

    if (gesture === 'squat') {
      const legPoints = ['lh', 'rh', 'lk', 'rk'];
      // A partly occluded knee is usable when the other joints support it.
      // Require evidence on both sides even when an ankle is out of frame.
      const legAnchors = side => ['h', 'k', 'a'].filter(joint => visible(I[side + joint])).length;
      const leftAnchors = legAnchors('l'), rightAnchors = legAnchors('r');
      if (!legPoints.every(name => reliable(I[name], .28)) || !leftAnchors || !rightAnchors || leftAnchors + rightAnchors < 3)
        return missing('请后退一点，让腰部和两个膝盖进入画面。');
      const torso = (p.lh.y + p.rh.y - p.ls.y - p.rs.y) / 2;
      const cue = '请双脚站稳，同时弯曲双膝，蹲下后停半秒。';
      if (torso < width * .45 || Math.abs(p.lk.y - p.rk.y) > torso * .28) return adjust(cue);
      // From the front the knees bend toward the lens. Hip, knee and ankle
      // can stay on one image line, but BOTH projected thighs get shorter.
      const anklesCropped = !visible(I.la) && !visible(I.ra);
      const lowered = side => {
        const hip = p[side + 'h'], knee = p[side + 'k'], ankle = p[side + 'a'];
        const thighHeight = knee.y - hip.y;
        if (thighHeight < -torso * .45) return false;
        if (!visible(I[side + 'a'])) return thighHeight <= torso * (anklesCropped ? .48 : .55);
        const shinHeight = ankle.y - knee.y;
        if (shinHeight < torso * .30) return false;
        return (thighHeight <= torso * .64 && thighHeight <= shinHeight * .78) ||
          (angle(hip, knee, ankle) < 145 && thighHeight < shinHeight * .90);
      };
      if (lowered('l') && lowered('r')) return matched();
      return anklesCropped ? missing('请稍微后退，让脚踝也进入画面。') : adjust(cue);
    }

    if (!has(['lh', 'rh', 'lk', 'rk', 'la', 'ra'])) return missing('请后退一些，让腰部、膝盖和双脚完整进入画面。');
    const hipY = (p.lh.y + p.rh.y) / 2, shoulderY = (p.ls.y + p.rs.y) / 2;
    if (hipY - shoulderY < width * 0.35) return adjust('请保持上身直立，让肩膀和腰部清晰可见。');
    const leftAngle = angle(p.lh, p.lk, p.la), rightAngle = angle(p.rh, p.rk, p.ra);
    const leftLifted = p.ra.y - p.la.y > width * 0.32 && leftAngle < 150 && rightAngle > 155;
    const rightLifted = p.la.y - p.ra.y > width * 0.32 && rightAngle < 150 && leftAngle > 155;
    return leftLifted || rightLifted ? matched() : adjust('请抬起一只脚，另一条腿站稳并保持平衡。');
  }

  root.MMClassroomPoseClassifier = { evaluate };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.MMClassroomPoseClassifier;
})(typeof window !== 'undefined' ? window : globalThis);
