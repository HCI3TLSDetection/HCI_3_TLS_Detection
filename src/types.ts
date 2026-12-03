import type { Rect } from './lib/geometry';

export type Tool = 'pan' | 'region' | 'annotate';
export type RegionView = 'preview' | 'detail';
export type InspectorTab = 'annotations' | 'region';

export interface RegionRequest {
  token: number;
  slideId: string;
  rect: Rect;
  letter: string;
  progress: number;
}

export interface Guidance {
  icon: string;
  text: string;
  right: string;
}
