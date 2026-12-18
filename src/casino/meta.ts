import type { CasinoGame } from '../ui';
import { I } from '../components/Icons';

type Icon = (p: { size?: number }) => JSX.Element;

export const GAME_META: Record<CasinoGame, { name: string; desc: string; icon: Icon; hue: [string, string] }> = {
  dice: { name: 'Dice', desc: '숫자 하나로 승부. 확률을 직접 정해요.', icon: I.Dice, hue: ['#2f6bff', '#1b3a8f'] },
  mines: { name: 'Mines', desc: '지뢰를 피해 보석을 찾고 원할 때 멈춰요.', icon: I.Gem, hue: ['#1fbf75', '#0e6b43'] },
  limbo: { name: 'Limbo', desc: '목표 배당보다 높게 나오면 승리.', icon: I.Target, hue: ['#ff8a3d', '#a3431a'] },
  hilo: { name: 'HiLo', desc: '다음 카드가 높을까, 낮을까.', icon: I.Cards, hue: ['#e2475f', '#8c1e33'] },
  plinko: { name: 'Plinko', desc: '공을 떨어뜨려 바닥 배당을 받아요.', icon: I.Plinko, hue: ['#b04dff', '#5b1f99'] },
  keno: { name: 'Keno', desc: '40개 중 최대 10개를 골라 추첨.', icon: I.Keno, hue: ['#16b5c9', '#0b5e6c'] },
  chicken: { name: 'Chicken', desc: '차를 피해 한 칸씩 건너요. 멀리 갈수록 배당이 커져요.', icon: I.Chicken, hue: ['#ffcf3f', '#c2560f'] },
  moles: { name: 'Moles', desc: '두더지가 나올 구멍을 골라 내리쳐요.', icon: I.Mole, hue: ['#8bd450', '#3d7a1c'] },
  flip: { name: 'Flip', desc: '앞면일까 뒷면일까. 맞힐 때마다 두 배.', icon: I.Coin, hue: ['#5b8cff', '#2a2f9e'] },
  viper: { name: 'Viper', desc: '주사위를 굴려 보드를 돌아요. 뱀을 피해 배율을 쌓아요.', icon: I.Snake, hue: ['#2fd18b', '#0d5b4a'] },
  balloon: { name: 'Balloon', desc: '펌프할수록 커지는 배율. 터지기 전에 내려요.', icon: I.Balloon, hue: ['#ff5fa2', '#8e1f63'] },
  slot: { name: 'Slot', desc: '8개 이상 모이면 터지는 스캐터 슬롯. 배율 폭탄과 프리스핀.', icon: I.Slot, hue: ['#ff7a3d', '#7a1fa8'] },
  deadlock: { name: 'DEADLOCK', desc: '새벽 1–4시, 하루 한 번. 리볼버 한 자루, 실탄 한 발. 10,000× 앞에서 딜러가 사라져요.', icon: I.Cylinder, hue: ['#ff1f3d', '#12020a'] },
  yacht: { name: 'Yacht', desc: '주사위 5개, 3번의 굴림, 12개의 족보. 점수가 높을수록 배당이 커져요.', icon: I.Yacht, hue: ['#6a5cff', '#17124f'] },
  booster: { name: 'Booster', desc: '베이커리 카드 팩을 뜯어요. 카드 5장 배율의 합만큼 받아요.', icon: I.Pack, hue: ['#ffb547', '#9a3d12'] },
  gems: { name: 'Gems', desc: '보석 5개가 떨어져요. 같은 색을 맞춰 족보를 만들어요.', icon: I.Gems, hue: ['#3ad6ff', '#3b1d8f'] },
  dig: { name: 'Dig', desc: '드릴 세 대 중 하나를 골라요. 목표 깊이까지 파 내려가면 승리.', icon: I.Drill, hue: ['#d98a3a', '#3a1f10'] },
  blackjack: { name: 'Blackjack', desc: '21을 넘지 않게. 히트 · 스탠드 · 더블 · 스플릿.', icon: I.Spade, hue: ['#1f9d5c', '#0b3d2a'] },
  crash: { name: 'Crash', desc: '올라가는 배당, 터지기 전에 내려요.', icon: I.Rocket, hue: ['#f2b544', '#9a5b0d'] },
};
