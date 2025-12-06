export enum ToolType {
  BRUSH = 'BRUSH',
  ERASER = 'ERASER',
  MOVE = 'MOVE'
}

export interface Point {
  x: number;
  y: number;
}

export interface ImageDimensions {
  width: number;
  height: number;
}
