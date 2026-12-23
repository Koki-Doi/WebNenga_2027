// 裏で描く絵の一覧。名前 → [横, 縦, 描く関数]。paint-worker.js が、並んだ順に描いて届ける。
// 場面に出る順に並べてあるので、先に要る絵から届く。Worker で読むので、three と document には頼らない
// （文字を含む絵はページのフォントが要るため、ここには置かず scene-kit.js の ct で描く）
import {
  paintCarpet, paintFloorPool, paintWallpaper, paintWainscot, paintFramedPanel, paintCeilingGlow, paintPanelWall, paintDoorHeader,
  paintSoffit, paintColumn, paintDoorLeaf, paintHandle, paintLightColumn, paintDoorRays, paintDoorHalo,
} from './corridor-art.js';
import { paintStandWall, paintVomitory, paintStandRoof, paintAnnex } from './stadium-art.js';
import { paintCrowdAtlas } from './crowd-art.js';
import {
  COURSE_SKY, WIDE_SKY, PASS_SKY, LAUNCH_SKY, LAUNCH_BELT, launchBeltHeight,
  paintDome, paintClouds, paintCourseHorizon, paintTurf, paintWideSky, paintWideSun, paintPassSky, paintLaunchBelt, paintHedge,
} from './sky-art.js';
import {
  GATE_LEAF, paintGateLeaf, paintGildInk, paintGatePlates, paintCrestWave, paintCrestTop, paintGateEmblem, paintGateShadow,
  paintCardShade, paintCloseShade, paintDoorGlow,
} from './gate-art.js';
import { paintLampOff, paintLampOn, paintLampPlate } from './lamp-art.js';

// 描く範囲の縦横比に合わせて、横幅から縦を決める
const fit = (across, { width, height }) => [across, Math.round(across * height / width)];
const dome = (height, stops) => [4, height, (g, w, h) => paintDome(g, w, h, stops)];
const leaf = (across, kind) => [...fit(across, { width: GATE_LEAF.length, height: GATE_LEAF.top - GATE_LEAF.bottom }), (g, w, h) => paintGateLeaf(g, w, h, kind)];

export const PAINTINGS = Object.freeze({
  // 廊下と扉
  carpet: [1024, 1024, paintCarpet],
  floorPool: [64, 256, paintFloorPool],
  wallpaper: [768, 400, paintWallpaper],
  wainscot: [1024, 288, paintWainscot],
  framedPanel: [384, 470, paintFramedPanel],
  ceilingGlow: [256, 256, paintCeilingGlow],
  panelWall: [512, 1222, paintPanelWall],
  doorHeader: [1024, 216, paintDoorHeader],
  soffit: [128, 206, paintSoffit],
  column: [512, 256, paintColumn],
  doorLeft: [512, 1170, (g, w, h) => paintDoorLeaf(g, w, h, -1)],
  doorRight: [512, 1170, (g, w, h) => paintDoorLeaf(g, w, h, 1)],
  handle: [64, 64, paintHandle],
  lightColumn: [256, 512, paintLightColumn],
  doorRays: [512, 640, paintDoorRays],
  doorHalo: [64, 64, paintDoorHalo],
  // 観客席と、振り向いた先の走路
  crowd: [2048, 1024, paintCrowdAtlas],
  standWall: [512, 300, paintStandWall],
  vomitory: [1024, 160, paintVomitory],
  standRoof: [64, 768, paintStandRoof],
  annex: [128, 192, paintAnnex],
  domeCourse: dome(1024, COURSE_SKY.dome),
  clouds: [...fit(560, COURSE_SKY.view), (g, w, h) => paintClouds(g, w, h, COURSE_SKY)],
  horizon: [...fit(1540, COURSE_SKY.horizon.view), (g, w, h) => paintCourseHorizon(g, w, h, COURSE_SKY.horizon.view)],
  turf: [1024, 1024, paintTurf],
  closeShade: [4, 512, paintCloseShade],
  // ゲートの全景
  domeWide: dome(512, WIDE_SKY.dome),
  wideSky: [...fit(740, WIDE_SKY.view), paintWideSky],
  wideSun: [...fit(740, WIDE_SKY.view), paintWideSun],
  crestWave: [640, 264, paintCrestWave],
  crestTop: [664, 200, paintCrestTop],
  emblem: [768, 416, paintGateEmblem],
  gatePlates: [1280, 131, paintGatePlates],
  gateShadow: [64, 128, paintGateShadow],
  leafSilver: leaf(384, 'silver'),
  cardShade: [128, 189, paintCardShade],
  // 扉の前を横切るカット
  domeGate: dome(512, PASS_SKY.dome),
  passSky: [...fit(820, PASS_SKY.view), paintPassSky],
  doorGlow: [256, 392, paintDoorGlow],
  leafGold: leaf(384, 'gold'),
  leafRainbow: leaf(576, 'rainbow'),
  gildInk: [4, 256, paintGildInk],
  // 発走灯
  lampOff: [200, 184, paintLampOff],
  lampOn: [512, 471, paintLampOn],
  lampPlate: [512, 326, paintLampPlate],
  // 発走
  domeLaunch: dome(512, LAUNCH_SKY),
  launchBelt: [LAUNCH_BELT.width, launchBeltHeight, paintLaunchBelt],
  hedge: [512, 96, paintHedge],
});
