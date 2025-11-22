/// <reference types="@figma/plugin-typings" />

export interface PropertyChange {
  property: string; // "x", "y", "opacity", "width", "height", etc.
  displayName: string; // "Position X", "Position Y", "Opacity", etc.
  startValue: number;
  endValue: number;
  startTime: number; // ms, default 0
  endTime: number; // ms, default animationDuration
  parentFrameName: string;
  parentFrameId: string;
  layerName: string;
  layerPath: string;
  // Optional hex values for fill color changes
  startValueHex?: string;
  endValueHex?: string;
}

export interface LayerMatch {
  path: string;
  node1: SceneNode;
  node2: SceneNode;
  parentFrameName: string;
  parentFrameId: string;
}

export interface FrameData {
  frame: FrameNode;
  animationDuration: number; // ms
}

export interface TimelineData {
  propertyChanges: PropertyChange[];
  totalDuration: number; // ms
  frame1Id: string; // ID of start frame
  frame2Id: string; // ID of end frame
}

