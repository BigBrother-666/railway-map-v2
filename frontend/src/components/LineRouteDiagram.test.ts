import { describe, expect, it } from 'vitest';
import { chooseLayout, truncateText, wrapText } from './LineRouteDiagram';

// chooseLayout 只读取 stations.length 与 intervalCount
const axisOf = (stationCount: number, ring = false) =>
  ({
    stations: Array.from({ length: stationCount }, (_, i) => ({ name: `S${i}`, distance: i, progress: 0 })),
    intervalCount: ring ? stationCount : stationCount - 1,
  }) as unknown as Parameters<typeof chooseLayout>[1];

describe('chooseLayout', () => {
  it('非环线最小间距放得下时直线展示，间距按高度放大但不超过最大值', () => {
    // 5 站 4 区间：4*32+36=164 <= 400 → 直线，(400-36)/4=91 → 封顶 60
    expect(chooseLayout(false, axisOf(5), 400, 32, 60)).toEqual({ folded: false, stationGap: 60 });
    // (200-36)/4 = 41
    expect(chooseLayout(false, axisOf(5), 200, 32, 60)).toEqual({ folded: false, stationGap: 41 });
  });

  it('非环线最小间距仍超出可视高度时折叠，折叠间距按高度求最优', () => {
    // 21 站 20 区间：20*32+36=676 > 500 → 折叠；左侧 11 站 10 区间：(500-36-26)/10=43.8
    const r = chooseLayout(false, axisOf(21), 500, 32, 60);
    expect(r.folded).toBe(true);
    expect(r.stationGap).toBeCloseTo(43.8);
  });

  it('折叠后高度仍不足时间距不低于最小值，宽松时不超过最大值', () => {
    expect(chooseLayout(false, axisOf(60), 300, 32, 60)).toEqual({ folded: true, stationGap: 32 });
    expect(chooseLayout(false, axisOf(12), 380, 32, 60).stationGap).toBeLessThanOrEqual(60);
  });

  it('底抽屉按可用宽度拉开站距，不受侧栏最大站距限制', () => {
    expect(chooseLayout(false, axisOf(5), 320, 28, 60, true)).toEqual({ folded: false, stationGap: 71 });
    expect(chooseLayout(true, axisOf(6, true), 320, 28, 60, true)).toEqual({ folded: false, stationGap: 98 });
  });

  it('底抽屉宽度不足或尚未测量时使用最小站距且不折叠', () => {
    expect(chooseLayout(false, axisOf(60), 320, 28, 60, true)).toEqual({ folded: false, stationGap: 28 });
    expect(chooseLayout(true, axisOf(60, true), 320, 28, 60, true)).toEqual({ folded: false, stationGap: 28 });
    expect(chooseLayout(false, axisOf(5), null, 28, 60, true)).toEqual({ folded: false, stationGap: 28 });
  });

  it('环线从不折叠', () => {
    expect(chooseLayout(true, axisOf(30, true), 300, 32, 60).folded).toBe(false);
  });

  it('未测量时按直线 + 最小间距', () => {
    expect(chooseLayout(false, axisOf(30), null, 32, 60)).toEqual({ folded: false, stationGap: 32 });
  });
});

describe('wrapText', () => {
  // 每字符宽 10
  const measure = (text: string) => text.length * 10;

  it('放得下时不换行', () => {
    expect(wrapText('西直门', 100, measure)).toEqual(['西直门']);
  });

  it('中文按字断行', () => {
    expect(wrapText('国家体育场北站', 30, measure)).toEqual(['国家体', '育场北', '站']);
  });

  it('英文按空格断词，超长单词按字符拆分', () => {
    expect(wrapText('Olympic Green Station', 80, measure)).toEqual(['Olympic', 'Green', 'Station']);
    expect(wrapText('Abcdefghij', 40, measure)).toEqual(['Abcd', 'efgh', 'ij']);
  });

  it('连字符后可断行', () => {
    expect(wrapText('North-East', 60, measure)).toEqual(['North-', 'East']);
  });
});

describe('truncateText', () => {
  const measure = (text: string) => text.length * 10;

  it('放得下时原样返回', () => {
    expect(truncateText('Xizhimen', 100, measure)).toBe('Xizhimen');
  });

  it('超出时截断并以省略号结尾，宽度不超过上限', () => {
    const r = truncateText('Olympic Green Station', 80, measure);
    expect(r).toBe('Olympic…');
    expect(measure(r)).toBeLessThanOrEqual(80);
  });

  it('截断处的尾随空格会被去掉', () => {
    expect(truncateText('Olympic Green', 90, measure)).toBe('Olympic…');
  });
});
