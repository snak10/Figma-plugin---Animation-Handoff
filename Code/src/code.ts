/// <reference types="@figma/plugin-typings" />

import { PropertyChange, LayerMatch, FrameData, TimelineData } from './types';

// Module-level variable to store timeline data (avoid extending figma object)
let storedTimelineData: TimelineData | null = null;

// Show the plugin UI
figma.showUI(__html__, {
  width: 800,
  height: 700,
  themeColors: true,
});

// Log that plugin is starting
console.log('[Plugin] Plugin code loaded');
console.log('[Plugin] UI should be showing now');

// Handle messages from UI - SIMPLIFIED VERSION
figma.ui.onmessage = async (msg: any) => {
  console.log('[Plugin] ===== MESSAGE RECEIVED =====');
  console.log('[Plugin] Received message:', msg);
  console.log('[Plugin] Message type:', msg && msg.type);
  
  if (!msg || !msg.type) {
    console.error('[Plugin] Invalid message format:', msg);
    return;
  }

  // Handle test connection
  if (msg.type === 'test-connection') {
    console.log('[Plugin] Test connection received');
    figma.ui.postMessage({
      type: 'test-connection-response',
      message: 'Connection working!',
    });
    return;
  }
  
  if (msg.type === 'analyze-frames') {
    console.log('[Plugin] Processing analyze-frames message');
    try {
      console.log('[Plugin] Starting frame analysis...');
      const selection = figma.currentPage.selection;
      console.log('[Plugin] Selection count:', selection.length);
      
      // Determine which frames to analyze
      let frame1: FrameNode | null = null;
      let frame2: FrameNode | null = null;

      console.log('[Plugin] Determining frames to analyze based on selection...');
      if (selection.length === 2) {
        // User selected exactly 2 frames - use them
        const selected1 = selection[0];
        const selected2 = selection[1];
        
        if (selected1.type !== 'FRAME' || selected2.type !== 'FRAME') {
          const invalidType = selected1.type !== 'FRAME' ? selected1.type : selected2.type;
          const errorMsg = `Both selected items must be frames. Found: ${invalidType}`;
          console.error('[Plugin] Error:', errorMsg);
          figma.ui.postMessage({
            type: 'error',
            message: errorMsg,
          });
          return;
        }

        if (selected1.id === selected2.id) {
          const errorMsg = 'Please select two different frames';
          console.error('[Plugin] Error:', errorMsg);
          figma.ui.postMessage({
            type: 'error',
            message: errorMsg,
          });
          return;
        }

        // Determine which frame is the starting frame based on reactions
        const { startFrame, endFrame } = determineStartingFrame(selected1, selected2);
        frame1 = startFrame;
        frame2 = endFrame;
        console.log('[Plugin] Using two selected frames (determined order):', frame1.name, '->', frame2.name);
      } else if (selection.length === 1) {
        // User selected one frame - try to find connected frame
        const selectedFrame = selection[0];
        console.log('[Plugin] Selected frame:', selectedFrame.name, selectedFrame.id);
        
        if (selectedFrame.type !== 'FRAME') {
          const errorMsg = `Selected item must be a frame. Found: ${selectedFrame.type}`;
          console.error('[Plugin] Error:', errorMsg);
          figma.ui.postMessage({
            type: 'error',
            message: errorMsg,
          });
          return;
        }

        // Find the best matching frame (connected via Smart Animate)
        const connection = findConnectedFrame(selectedFrame);
        if (!connection) {
          const errorMsg = `No matching frame found for "${selectedFrame.name}". Please select both frames or ensure frames have similar layer names for Smart Animate.`;
          console.error('[Plugin] Error:', errorMsg);
          figma.ui.postMessage({
            type: 'error',
            message: errorMsg,
          });
          return;
        }

        frame1 = selectedFrame;
        frame2 = connection;
        console.log('[Plugin] Found connected frame:', frame2.name, frame2.id);
      } else {
        // No selection or too many selected
        const errorMsg = `Please select 1 or 2 frames to analyze (currently selected: ${selection.length}). For Smart Animate, select the starting frame or both start and end frames.`;
        console.error('[Plugin] Error:', errorMsg);
        figma.ui.postMessage({
          type: 'error',
          message: errorMsg,
        });
        return;
      }

      console.log('[Plugin] Analyzing frames:', frame1.name, '->', frame2.name);

      // Get animation duration from prototype connection between the two frames
      const animationDuration = getAnimationDuration(frame1, frame2);
      console.log('[Plugin] Final animation duration:', animationDuration, 'ms');
      
      // Analyze frames
      console.log('[Plugin] Starting property comparison...');
      const propertyChanges = analyzeFrames(frame1, frame2);
      console.log('[Plugin] Found property changes:', propertyChanges.length);
      
      if (propertyChanges.length === 0) {
        const errorMsg = `No property changes detected between "${frame1.name}" and "${frame2.name}". Ensure layers have matching names.`;
        console.warn('[Plugin] Warning:', errorMsg);
        figma.ui.postMessage({
          type: 'error',
          message: errorMsg,
        });
        return;
      }

      // Set default end time to animation duration for all changes
      // Create completely new objects to avoid any extensibility issues
      const processedChanges = propertyChanges.map(change => {
        const newChange: PropertyChange = {
          property: change.property,
          displayName: change.displayName,
          startValue: change.startValue,
          endValue: change.endValue,
          startTime: change.startTime,
          endTime: change.endTime === 300 ? animationDuration : change.endTime,
          parentFrameName: change.parentFrameName,
          parentFrameId: change.parentFrameId,
          layerName: change.layerName,
          layerPath: change.layerPath,
          // Preserve hex color values
          startValueHex: change.startValueHex,
          endValueHex: change.endValueHex,
        };
        return newChange;
      });

      const timelineData: TimelineData = {
        propertyChanges: processedChanges,
        totalDuration: animationDuration,
        frame1Id: frame1.id,
        frame2Id: frame2.id,
      };

      // Store for export
      storedTimelineData = timelineData;

      console.log('[Plugin] Sending timeline data to UI');
      figma.ui.postMessage({
        type: 'timeline-data',
        data: timelineData,
      });
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown error';
      console.error('[Plugin] Exception:', errorMsg, error);
      figma.ui.postMessage({
        type: 'error',
        message: `Error: ${errorMsg}. Check console for details.`,
      });
    }
  }

  if (msg.type === 'update-timeline') {
    // Store updated timeline data for export
    storedTimelineData = msg.data;
    figma.ui.postMessage({
      type: 'timeline-updated',
    });
  }

  if (msg.type === 'export-to-figma') {
    try {
      let timelineData: TimelineData | null = storedTimelineData;
      
      // Use data from message if provided (updated timeline)
      if (msg.data) {
        timelineData = msg.data;
        storedTimelineData = msg.data;
      }
      
      if (!timelineData) {
        figma.ui.postMessage({
          type: 'error',
          message: 'No timeline data to export. Please analyze frames first.',
        });
        return;
      }

      await exportTimelineToFigma(timelineData);
      figma.ui.postMessage({
        type: 'export-complete',
      });
    } catch (error) {
      figma.ui.postMessage({
        type: 'error',
        message: `Export error: ${error instanceof Error ? error.message : 'Unknown error'}`,
      });
    }
  }

  if (msg.type === 'close') {
    figma.closePlugin();
  }
};

// Get animation duration from prototype transition between two frames using reactions API
function getAnimationDuration(frame1: FrameNode, frame2: FrameNode): number {
  console.log('[Plugin] Attempting to get animation duration from frame1:', frame1.name, 'to frame2:', frame2.name);
  
  // Use reactions API (the correct way to access prototype transitions in Figma Plugin API)
  const frameWithReactions = frame1 as any;
  
  // Check if frame has reactions
  if (frameWithReactions && 'reactions' in frameWithReactions) {
    const reactions = frameWithReactions.reactions;
    console.log('[Plugin] Frame1 has', reactions?.length || 0, 'reaction(s)');
    
    if (reactions && Array.isArray(reactions) && reactions.length > 0) {
      // Iterate through reactions to find the one that connects to frame2
      for (let i = 0; i < reactions.length; i++) {
        const reaction = reactions[i];
        console.log('[Plugin] Reaction', i, ':', JSON.stringify(reaction, null, 2));
        
        // Check if this reaction is a NAVIGATE or SWAP action
        if (reaction.action && 
            (reaction.action.navigation === 'NAVIGATE' || reaction.action.navigation === 'SWAP')) {
          
          // Check if this reaction targets frame2
          let matchesDestination = false;
          
          if (reaction.action.destinationId === frame2.id || 
              reaction.action.destinationId === frame2.id) {
            matchesDestination = true;
            console.log('[Plugin] Reaction matches destination (frame2.id)');
          }
          
          // Also check if there's only one reaction, use it regardless
          if (matchesDestination || reactions.length === 1) {
            const transition = reaction.action.transition;
            
            if (transition && transition.duration != null) {
              // Duration is in seconds, convert to milliseconds
              const durationMs = transition.duration * 1000;
              console.log('[Plugin] ✓ Found transition duration:', transition.duration, 's =', durationMs, 'ms');
              
              // Log easing curve details for reference
              if (transition.easing) {
                if (transition.easing.type === 'CUSTOM_CUBIC_BEZIER' && transition.easing.easingFunctionCubicBezier) {
                  const { x1, y1, x2, y2 } = transition.easing.easingFunctionCubicBezier;
                  console.log('[Plugin] Easing: Cubic Bezier (', x1, ',', y1, '), (', x2, ',', y2, ')');
                } else {
                  console.log('[Plugin] Easing Type:', transition.easing.type);
                }
              }
              
              return durationMs;
            } else {
              console.warn('[Plugin] Reaction found but transition.duration is null or undefined');
            }
          }
        }
      }
    }
  } else {
    console.log('[Plugin] Frame1 does not have reactions property');
  }
  
  // Fallback: Check frame2 for reactions pointing back to frame1
  console.log('[Plugin] No duration found in frame1 reactions, checking frame2...');
  const frame2WithReactions = frame2 as any;
  
  if (frame2WithReactions && 'reactions' in frame2WithReactions) {
    const reactions2 = frame2WithReactions.reactions;
    console.log('[Plugin] Frame2 has', reactions2?.length || 0, 'reaction(s)');
    
    if (reactions2 && Array.isArray(reactions2) && reactions2.length > 0) {
      for (const reaction of reactions2) {
        if (reaction.action && 
            (reaction.action.navigation === 'NAVIGATE' || reaction.action.navigation === 'SWAP') &&
            (reaction.action.destinationId === frame1.id || reactions2.length === 1)) {
          
          const transition = reaction.action.transition;
          if (transition && transition.duration != null) {
            const durationMs = transition.duration * 1000;
            console.log('[Plugin] ✓ Found transition duration in frame2:', transition.duration, 's =', durationMs, 'ms');
            return durationMs;
          }
        }
      }
    }
  }
  
  // Final fallback
  console.warn('[Plugin] ⚠ No transition duration found in reactions, using default 300ms');
  return 300; // Default duration in ms
}

// Determine which frame is the starting frame when two frames are selected
// The starting frame is the one that has a reaction (prototype transition) pointing to the other frame
function determineStartingFrame(frame1: FrameNode, frame2: FrameNode): { startFrame: FrameNode; endFrame: FrameNode } {
  console.log('[Plugin] Determining starting frame between:', frame1.name, 'and', frame2.name);
  
  // Check if frame1 has a reaction pointing to frame2
  const frame1WithReactions = frame1 as any;
  if (frame1WithReactions && 'reactions' in frame1WithReactions) {
    const reactions1 = frame1WithReactions.reactions;
    if (reactions1 && Array.isArray(reactions1) && reactions1.length > 0) {
      for (const reaction of reactions1) {
        if (reaction.action && 
            (reaction.action.navigation === 'NAVIGATE' || reaction.action.navigation === 'SWAP')) {
          
          // Check if this reaction targets frame2
          if (reaction.action.destinationId === frame2.id) {
            console.log('[Plugin] ✓ Frame1 has reaction to Frame2 -> Frame1 is starting frame');
            return { startFrame: frame1, endFrame: frame2 };
          }
        }
      }
    }
  }
  
  // Check if frame2 has a reaction pointing to frame1
  const frame2WithReactions = frame2 as any;
  if (frame2WithReactions && 'reactions' in frame2WithReactions) {
    const reactions2 = frame2WithReactions.reactions;
    if (reactions2 && Array.isArray(reactions2) && reactions2.length > 0) {
      for (const reaction of reactions2) {
        if (reaction.action && 
            (reaction.action.navigation === 'NAVIGATE' || reaction.action.navigation === 'SWAP')) {
          
          // Check if this reaction targets frame1
          if (reaction.action.destinationId === frame1.id) {
            console.log('[Plugin] ✓ Frame2 has reaction to Frame1 -> Frame2 is starting frame');
            return { startFrame: frame2, endFrame: frame1 };
          }
        }
      }
    }
  }
  
  // If no reactions found, try using frame position as heuristic
  // Frames are typically laid out left-to-right or top-to-bottom
  // Leftmost or topmost frame is usually the starting frame
  console.log('[Plugin] ⚠ No reactions found, using position heuristic');
  const frame1X = frame1.x;
  const frame1Y = frame1.y;
  const frame2X = frame2.x;
  const frame2Y = frame2.y;
  
  // Check if frames are arranged horizontally (use X position)
  // Or vertically (use Y position)
  const horizontalDistance = Math.abs(frame1X - frame2X);
  const verticalDistance = Math.abs(frame1Y - frame2Y);
  
  if (horizontalDistance > verticalDistance) {
    // Horizontal layout - leftmost is start
    if (frame1X < frame2X) {
      console.log('[Plugin] Using horizontal layout: frame1 (left) is start');
      return { startFrame: frame1, endFrame: frame2 };
    } else {
      console.log('[Plugin] Using horizontal layout: frame2 (left) is start');
      return { startFrame: frame2, endFrame: frame1 };
    }
  } else {
    // Vertical layout - topmost is start
    if (frame1Y < frame2Y) {
      console.log('[Plugin] Using vertical layout: frame1 (top) is start');
      return { startFrame: frame1, endFrame: frame2 };
    } else {
      console.log('[Plugin] Using vertical layout: frame2 (top) is start');
      return { startFrame: frame2, endFrame: frame1 };
    }
  }
}

// Find the frame connected via prototype transition
function findConnectedFrame(frame: FrameNode): FrameNode | null {
  const page = frame.parent;
  if (!page || page.type !== 'PAGE') {
    console.warn('[Plugin] Frame has no page parent');
    return null;
  }
  
  // Get all frames on the page
  const allFrames = page.findAll(node => 
    node.type === 'FRAME' && node.id !== frame.id
  ) as FrameNode[];
  
  // For Smart Animate, typically the connected frame is another frame
  // that shares similar layer names. We'll find the most similar frame
  // by checking layer matching
  let bestMatch: FrameNode | null = null;
  let bestMatchScore = 0;
  
  for (const otherFrame of allFrames) {
    const matches = findMatchingLayers(frame, otherFrame);
    if (matches.length > bestMatchScore) {
      bestMatchScore = matches.length;
      bestMatch = otherFrame;
    }
  }
  
  console.log('[Plugin] Best matching frame:', bestMatch?.name, 'with', bestMatchScore, 'matches');
  
  // Only return if we found a reasonable match (at least 1 matching layer)
  return bestMatchScore > 0 ? bestMatch : null;
}

// Find matching layers between two frames
function findMatchingLayers(frame1: FrameNode, frame2: FrameNode): LayerMatch[] {
  const matches: LayerMatch[] = [];
  console.log('[Plugin] Finding matching layers between', frame1.name, 'and', frame2.name);
  
  const frame1Layers = getAllLayers(frame1, []);
  const frame2Layers = getAllLayers(frame2, []);
  
  console.log('[Plugin] Frame 1 layers:', frame1Layers.length, 'Frame 2 layers:', frame2Layers.length);

  if (frame1Layers.length === 0 || frame2Layers.length === 0) {
    return matches;
  }

  // Create a map of frame2 layers by path for quick lookup
  // Also try matching by name as fallback
  const frame2MapByPath = new Map<string, SceneNode>();
  const frame2MapByName = new Map<string, SceneNode[]>();
  
  for (const { path, node } of frame2Layers) {
    frame2MapByPath.set(path, node);
    
    // Build name-based map for fallback matching
    const name = node.name;
    if (!frame2MapByName.has(name)) {
      frame2MapByName.set(name, []);
    }
    frame2MapByName.get(name)!.push(node);
  }

  // Match layers by path first (most reliable)
  for (const { path, node: node1 } of frame1Layers) {
    let node2 = frame2MapByPath.get(path);
    
    // If no exact path match, try name matching (only if types match)
    if (!node2 && frame2MapByName.has(node1.name)) {
      const candidates = frame2MapByName.get(node1.name)!;
      node2 = candidates.find(n => n.type === node1.type);
    }
    
    if (node2 && node1.type === node2.type) {
      // Find the parent frame - use frame1 or frame2 as the parent
      // For Smart Animate, the parent is typically one of the frames being compared
      let parentFrame: FrameNode | null = null;
      
      // Check if node1's parent is frame1 or frame2
      let currentParent = node1.parent;
      while (currentParent && currentParent.type !== 'PAGE') {
        if (currentParent.type === 'FRAME') {
          const frameParent = currentParent as FrameNode;
          // Use frame1 or frame2 as parent (whichever contains this node)
          if (frameParent.id === frame1.id || frameParent.id === frame2.id) {
            parentFrame = frameParent;
            break;
          }
          // Or use the immediate frame parent
          parentFrame = frameParent;
          break;
        }
        currentParent = currentParent.parent;
      }
      
      // Fallback: use frame1 as parent if we couldn't find one
      if (!parentFrame) {
        parentFrame = frame1;
      }
      
      matches.push({
        path,
        node1,
        node2,
        parentFrameName: parentFrame.name,
        parentFrameId: parentFrame.id,
      });
    }
  }

  return matches;
}

// Get all layers from a frame with their hierarchy paths
// Include index in path to handle multiple elements with the same name
function getAllLayers(node: SceneNode, path: string[], parentChildren?: readonly SceneNode[]): Array<{ path: string; node: SceneNode }> {
  const layers: Array<{ path: string; node: SceneNode }> = [];
  
  // Build path with index if this node is a sibling to others with the same name
  let nodePathSegment = node.name;
  if (parentChildren) {
    const siblingsWithSameName = parentChildren.filter(child => child.name === node.name);
    if (siblingsWithSameName.length > 1) {
      const index = siblingsWithSameName.indexOf(node);
      nodePathSegment = `${node.name}[${index}]`;
    }
  }
  
  const currentPath = [...path, nodePathSegment];

  // Add current node if it's not the root frame
  if (node.type !== 'FRAME' || path.length > 0) {
    layers.push({
      path: currentPath.join('/'),
      node,
    });
  }

  // Recursively get children, passing the children array so we can calculate indices
  if ('children' in node && node.children.length > 0) {
    for (const child of node.children) {
      layers.push(...getAllLayers(child, currentPath, node.children));
    }
  }

  return layers;
}

// Analyze frames and detect property changes
function analyzeFrames(frame1: FrameNode, frame2: FrameNode): PropertyChange[] {
  console.log('[Plugin] Analyzing frames for property changes...');
  const matches = findMatchingLayers(frame1, frame2);
  
  if (matches.length === 0) {
    console.warn('[Plugin] No matching layers found between frames');
    return [];
  }
  
  console.log('[Plugin] Found', matches.length, 'matching layers');
  const changes: PropertyChange[] = [];

  for (const match of matches) {
    try {
      console.log('[Plugin] Comparing properties for layer:', match.path);
      const propertyChanges = compareProperties(match);
      console.log('[Plugin] Found', propertyChanges.length, 'property changes for', match.path);
      changes.push(...propertyChanges);
    } catch (error) {
      // Skip layers that can't be compared
      console.error(`[Plugin] Error comparing properties for ${match.path}:`, error);
    }
  }

  console.log('[Plugin] Total property changes found:', changes.length);
  return changes;
}

// Compare properties between two matched nodes
function compareProperties(match: LayerMatch): PropertyChange[] {
  const changes: PropertyChange[] = [];
  const { node1, node2, parentFrameName, parentFrameId } = match;

  // Compare position
  if ('x' in node1 && 'x' in node2) {
    if (Math.abs(node1.x - node2.x) > 0.01) {
      const change: PropertyChange = {
        property: 'x',
        displayName: 'Position X',
        startValue: node1.x,
        endValue: node2.x,
        startTime: 0,
        endTime: 300, // Default duration
        parentFrameName: parentFrameName,
        parentFrameId: parentFrameId,
        layerName: node1.name,
        layerPath: match.path,
      };
      changes.push(change);
    }
  }

  if ('y' in node1 && 'y' in node2) {
    if (Math.abs(node1.y - node2.y) > 0.01) {
      const change: PropertyChange = {
        property: 'y',
        displayName: 'Position Y',
        startValue: node1.y,
        endValue: node2.y,
        startTime: 0,
        endTime: 300,
        parentFrameName: parentFrameName,
        parentFrameId: parentFrameId,
        layerName: node1.name,
        layerPath: match.path,
      };
      changes.push(change);
    }
  }

  // Compare size
  if ('width' in node1 && 'width' in node2) {
    if (Math.abs(node1.width - node2.width) > 0.01) {
      const change: PropertyChange = {
        property: 'width',
        displayName: 'Width',
        startValue: node1.width,
        endValue: node2.width,
        startTime: 0,
        endTime: 300,
        parentFrameName: parentFrameName,
        parentFrameId: parentFrameId,
        layerName: node1.name,
        layerPath: match.path,
      };
      changes.push(change);
    }
  }

  if ('height' in node1 && 'height' in node2) {
    if (Math.abs(node1.height - node2.height) > 0.01) {
      const change: PropertyChange = {
        property: 'height',
        displayName: 'Height',
        startValue: node1.height,
        endValue: node2.height,
        startTime: 0,
        endTime: 300,
        parentFrameName: parentFrameName,
        parentFrameId: parentFrameId,
        layerName: node1.name,
        layerPath: match.path,
      };
      changes.push(change);
    }
  }

  // Compare opacity
  if ('opacity' in node1 && 'opacity' in node2) {
    const opacity1 = node1.opacity != null ? node1.opacity : 1;
    const opacity2 = node2.opacity != null ? node2.opacity : 1;
    if (Math.abs(opacity1 - opacity2) > 0.01) {
      const change: PropertyChange = {
        property: 'opacity',
        displayName: 'Opacity',
        startValue: opacity1,
        endValue: opacity2,
        startTime: 0,
        endTime: 300,
        parentFrameName: parentFrameName,
        parentFrameId: parentFrameId,
        layerName: node1.name,
        layerPath: match.path,
      };
      changes.push(change);
    }
  }

  // Compare rotation
  if ('rotation' in node1 && 'rotation' in node2) {
    if (Math.abs(node1.rotation - node2.rotation) > 0.01) {
      const change: PropertyChange = {
        property: 'rotation',
        displayName: 'Rotation',
        startValue: (node1.rotation * 180) / Math.PI, // Convert to degrees
        endValue: (node2.rotation * 180) / Math.PI,
        startTime: 0,
        endTime: 300,
        parentFrameName: parentFrameName,
        parentFrameId: parentFrameId,
        layerName: node1.name,
        layerPath: match.path,
      };
      changes.push(change);
    }
  }

  // Compare fill color
  if ('fills' in node1 && 'fills' in node2) {
    // Check if fills is an array (it can be a symbol for instances)
    const fills1 = Array.isArray(node1.fills) ? node1.fills : [];
    const fills2 = Array.isArray(node2.fills) ? node2.fills : [];
    
    // Compare fill presence
    const hasFill1 = fills1.length > 0 && fills1[0] && fills1[0].type !== 'IMAGE';
    const hasFill2 = fills2.length > 0 && fills2[0] && fills2[0].type !== 'IMAGE';
    
    if (hasFill1 && hasFill2) {
      const fill1 = fills1[0];
      const fill2 = fills2[0];
      
      // Compare solid fills
      if (fill1.type === 'SOLID' && fill2.type === 'SOLID') {
        const color1 = fill1.color;
        const color2 = fill2.color;
        
        // Compare RGB values
        const r1 = color1.r;
        const g1 = color1.g;
        const b1 = color1.b;
        const r2 = color2.r;
        const g2 = color2.g;
        const b2 = color2.b;
        
        const hasColorChange = Math.abs(r1 - r2) > 0.01 || 
                               Math.abs(g1 - g2) > 0.01 || 
                               Math.abs(b1 - b2) > 0.01;
        
        // Compare opacity
        const opacity1 = fill1.opacity != null ? fill1.opacity : 1;
        const opacity2 = fill2.opacity != null ? fill2.opacity : 1;
        const hasOpacityChange = Math.abs(opacity1 - opacity2) > 0.01;
        
        if (hasColorChange) {
          // Convert RGB to hex for display
          const toHex = (val: number) => Math.round(val * 255).toString(16).padStart(2, '0');
          const hex1 = `#${toHex(r1)}${toHex(g1)}${toHex(b1)}`;
          const hex2 = `#${toHex(r2)}${toHex(g2)}${toHex(b2)}`;
          
          const change: PropertyChange = {
            property: 'fillColor',
            displayName: 'Fill Color',
            startValue: 0, // Store as numeric for timeline, but we'll display hex
            endValue: 1,
            startTime: 0,
            endTime: 300,
            parentFrameName: parentFrameName,
            parentFrameId: parentFrameId,
            layerName: node1.name,
            layerPath: match.path,
            // Store hex values for display (part of interface now)
            startValueHex: hex1,
            endValueHex: hex2,
          };
          changes.push(change);
        }
        
        // Separate opacity change if color is the same
        if (hasOpacityChange && !hasColorChange) {
          const change: PropertyChange = {
            property: 'fillOpacity',
            displayName: 'Fill Opacity',
            startValue: opacity1,
            endValue: opacity2,
            startTime: 0,
            endTime: 300,
            parentFrameName: parentFrameName,
            parentFrameId: parentFrameId,
            layerName: node1.name,
            layerPath: match.path,
          };
          changes.push(change);
        }
      }
    } else if (hasFill1 !== hasFill2) {
      // Fill presence changed
      const change: PropertyChange = {
        property: 'fillEnabled',
        displayName: 'Fill',
        startValue: hasFill1 ? 1 : 0,
        endValue: hasFill2 ? 1 : 0,
        startTime: 0,
        endTime: 300,
        parentFrameName: parentFrameName,
        parentFrameId: parentFrameId,
        layerName: node1.name,
        layerPath: match.path,
      };
      changes.push(change);
    }
  }

  // Compare stroke properties
  if ('strokes' in node1 && 'strokes' in node2) {
    const hasStroke1 = node1.strokes && node1.strokes.length > 0;
    const hasStroke2 = node2.strokes && node2.strokes.length > 0;

    if (hasStroke1 !== hasStroke2) {
      // Stroke presence changed
      const change: PropertyChange = {
        property: 'strokeEnabled',
        displayName: 'Stroke',
        startValue: hasStroke1 ? 1 : 0,
        endValue: hasStroke2 ? 1 : 0,
        startTime: 0,
        endTime: 300,
        parentFrameName: parentFrameName,
        parentFrameId: parentFrameId,
        layerName: node1.name,
        layerPath: match.path,
      };
      changes.push(change);
    }

    // Compare stroke weight
    if ('strokeWeight' in node1 && 'strokeWeight' in node2) {
      const weight1 = typeof node1.strokeWeight === 'number' ? node1.strokeWeight : 0;
      const weight2 = typeof node2.strokeWeight === 'number' ? node2.strokeWeight : 0;
      if (Math.abs(weight1 - weight2) > 0.01) {
        const change: PropertyChange = {
          property: 'strokeWeight',
          displayName: 'Stroke Weight',
          startValue: weight1,
          endValue: weight2,
          startTime: 0,
          endTime: 300,
          parentFrameName: parentFrameName,
          parentFrameId: parentFrameId,
          layerName: node1.name,
          layerPath: match.path,
        };
        changes.push(change);
      }
    }
  }

  // Compare effects (shadows, blurs)
  if ('effects' in node1 && 'effects' in node2) {
    const effects1 = node1.effects || [];
    const effects2 = node2.effects || [];

    if (effects1.length !== effects2.length) {
      const change: PropertyChange = {
        property: 'effectsCount',
        displayName: 'Effects Count',
        startValue: effects1.length,
        endValue: effects2.length,
        startTime: 0,
        endTime: 300,
        parentFrameName: parentFrameName,
        parentFrameId: parentFrameId,
        layerName: node1.name,
        layerPath: match.path,
      };
      changes.push(change);
    }
  }

  return changes;
}

// Generate color palette for nodes with good contrast for white text labels
function generateNodeColorPalette(changesByNode: Map<string, PropertyChange[]>): Map<string, RGB> {
  // Predefined palette of darker, more saturated colors for good contrast with white text
  // These colors are chosen to be visually distinct while maintaining readability
  const colorPalette: RGB[] = [
    { r: 0.2, g: 0.4, b: 0.9 },    // Dark Blue - good contrast
    { r: 0.2, g: 0.6, b: 0.3 },    // Dark Green - good contrast
    { r: 0.5, g: 0.2, b: 0.8 },    // Dark Purple - good contrast
    { r: 0.8, g: 0.3, b: 0.1 },    // Dark Orange/Red - good contrast
    { r: 0.7, g: 0.1, b: 0.2 },    // Dark Red - good contrast
    { r: 0.1, g: 0.5, b: 0.6 },    // Dark Teal - good contrast
    { r: 0.7, g: 0.2, b: 0.6 },    // Dark Magenta - good contrast
    { r: 0.6, g: 0.4, b: 0.1 },    // Dark Yellow/Brown - good contrast
    { r: 0.3, g: 0.2, b: 0.7 },    // Dark Indigo - good contrast
    { r: 0.1, g: 0.3, b: 0.5 },    // Very Dark Blue - good contrast
    { r: 0.4, g: 0.6, b: 0.1 },    // Dark Olive - good contrast
    { r: 0.6, g: 0.3, b: 0.1 },    // Dark Brown - good contrast
  ];
  
  const nodeColors = new Map<string, RGB>();
  let colorIndex = 0;
  
  for (const [layerPath] of changesByNode) {
    nodeColors.set(layerPath, colorPalette[colorIndex % colorPalette.length]);
    colorIndex++;
  }
  
  return nodeColors;
}

// Find node by layerPath in a frame
function findNodeByLayerPath(frame: FrameNode, layerPath: string): SceneNode | null {
  const pathParts = layerPath.split('/');
  let current: SceneNode | null = frame;
  
  for (const part of pathParts) {
    if (!current || !('children' in current)) {
      return null;
    }
    
    // Handle indexed paths like "Node[0]"
    const match = part.match(/^(.+)\[(\d+)\]$/);
    if (match) {
      const name = match[1];
      const index = parseInt(match[2], 10);
      const matchingNodes: SceneNode[] = current.children.filter(child => child.name === name) as SceneNode[];
      if (index < matchingNodes.length) {
        current = matchingNodes[index];
      } else {
        return null;
      }
    } else {
      // Find by name
      const found: SceneNode | undefined = current.children.find(child => child.name === part) as SceneNode | undefined;
      if (!found) {
        return null;
      }
      current = found;
    }
  }
  
  return current;
}

// Find node by name only (fallback for path mismatches)
function findNodeByName(frame: FrameNode, nodeName: string): SceneNode | null {
  try {
    // Direct search through frame children first (more efficient and safer)
    function searchRecursive(node: SceneNode, targetName: string): SceneNode | null {
      if (node.name === targetName) {
        return node;
      }
      
      if ('children' in node && node.children) {
        for (const child of node.children) {
          const found = searchRecursive(child, targetName);
          if (found) {
            return found;
          }
        }
      }
      
      return null;
    }
    
    return searchRecursive(frame, nodeName);
  } catch (error) {
    console.error('[Plugin] Error in findNodeByName:', error);
    // Fallback to getAllLayers approach
    try {
      const allLayers = getAllLayers(frame, []);
      const matches = allLayers.filter(layer => layer.node.name === nodeName);
      return matches.length > 0 ? matches[0].node : null;
    } catch (fallbackError) {
      console.error('[Plugin] Error in findNodeByName fallback:', fallbackError);
      return null;
    }
  }
}

// Get all available layer paths in a frame (for debugging)
function getAllLayerPathsInFrame(frame: FrameNode): string[] {
  const allLayers = getAllLayers(frame, []);
  return allLayers.map(layer => layer.path);
}

// Create overlay label with rounded background and text
// Based on Figma design: purple background, white text, rounded corners
async function createOverlayLabel(nodeName: string, color: RGB): Promise<FrameNode> {
  // Create frame for the label container (will use autolayout)
  const labelFrame = figma.createFrame();
  labelFrame.name = `Label: ${nodeName}`;
  labelFrame.layoutMode = 'HORIZONTAL';
  labelFrame.primaryAxisSizingMode = 'AUTO';
  labelFrame.counterAxisSizingMode = 'AUTO';
  labelFrame.paddingLeft = 4;
  labelFrame.paddingRight = 6;
  labelFrame.paddingTop = 2;
  labelFrame.paddingBottom = 2;
  labelFrame.itemSpacing = 0;
  
  // Set rounded corners: top-left 2px, others 8px
  labelFrame.topLeftRadius = 2;
  labelFrame.topRightRadius = 8;
  labelFrame.bottomRightRadius = 8;
  labelFrame.bottomLeftRadius = 8;
  
  // Set background color to match overlay color (purple-like from design)
  // Use the same color as the overlay for consistency
  labelFrame.fills = [{ type: 'SOLID', color: color }];
  
  // Create text node for the label
  const labelText = figma.createText();
  
  // Load monospace font with semibold weight for text
  // Try common monospace fonts in order of preference
  let fontLoaded = false;
  const fontFamilies = [
    { family: 'Roboto Mono', style: 'SemiBold' },
    { family: 'Fira Code', style: 'SemiBold' },
    { family: 'Courier New', style: 'Bold' },
    { family: 'Monaco', style: 'Bold' },
    { family: 'Menlo', style: 'Bold' },
    { family: 'Consolas', style: 'Bold' },
  ];
  
  for (const font of fontFamilies) {
    try {
      await figma.loadFontAsync({ family: font.family, style: font.style });
      // Set font properties
      labelText.fontName = { family: font.family, style: font.style };
      fontLoaded = true;
      console.log('[Plugin] Loaded font for label:', font.family, font.style);
      break;
    } catch (e) {
      // Try next font
      continue;
    }
  }
  
  // Fallback to any available monospace font
  if (!fontLoaded) {
    try {
      await figma.loadFontAsync({ family: 'Roboto Mono', style: 'Regular' });
      labelText.fontName = { family: 'Roboto Mono', style: 'Regular' };
      fontLoaded = true;
    } catch (e) {
      console.error('[Plugin] Error loading monospace font for overlay label:', e);
    }
  }
  
  // Convert to uppercase and set text properties
  labelText.characters = nodeName.toUpperCase();
  labelText.fontSize = 10;
  labelText.fills = [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 } }]; // White text
  labelText.name = 'Label Text';
  
  // Append text to frame
  labelFrame.appendChild(labelText);
  
  // Auto-resize frame to fit text
  labelFrame.primaryAxisSizingMode = 'AUTO';
  labelFrame.counterAxisSizingMode = 'AUTO';
  
  console.log('[Plugin] Created overlay label:', nodeName, 'size:', labelFrame.width, 'x', labelFrame.height);
  return labelFrame;
}

// Create element overlay rectangle with dotted border, 10% larger than element, centered
// Returns the overlay and the offset needed to center it on the element
function createElementOverlay(node: SceneNode, color: RGB): { overlay: RectangleNode; offsetX: number; offsetY: number } {
  try {
    const overlay = figma.createRectangle();
    
    // Safely read node properties
    const nodeWidth = 'width' in node ? node.width : 100;
    const nodeHeight = 'height' in node ? node.height : 100;
    const nodeName = node.name || 'Unknown';
    
    // Calculate overlay size: 10% larger than element
    const overlayWidth = nodeWidth * 1.1;
    const overlayHeight = nodeHeight * 1.1;
    
    // Calculate offset: 5% of element size (to center the 10% larger overlay)
    const offsetX = nodeWidth * 0.05;
    const offsetY = nodeHeight * 0.05;
    
    // Set properties with individual try-catch blocks to isolate errors
    try {
      overlay.resize(overlayWidth, overlayHeight);
    } catch (e) {
      console.error('[Plugin] Error resizing overlay:', e);
      // Continue with default size if resize fails
    }
    
    // Remove fill - only show border
    try {
      overlay.fills = []; // No fill, only border
    } catch (e) {
      console.error('[Plugin] Error setting overlay fills:', e);
    }
    
    try {
      overlay.strokes = [{ type: 'SOLID', color: color }];
      overlay.strokeWeight = 4; // Increased to 4px
      // Set dotted border pattern using dashPattern property (correct Figma API property name)
      // [3, 3] creates a dotted pattern: 3px dash, 3px gap
      overlay.dashPattern = [3, 3]; // Dotted border pattern
      console.log('[Plugin] Set dotted border pattern on overlay:', overlay.dashPattern);
    } catch (e) {
      console.error('[Plugin] Error setting overlay strokes or dashPattern:', e);
      // Try setting dashPattern separately if strokes succeeded
      try {
        overlay.dashPattern = [3, 3];
        console.log('[Plugin] Set dotted border pattern on overlay (retry):', overlay.dashPattern);
      } catch (e2) {
        console.error('[Plugin] Error setting overlay dashPattern on retry:', e2);
      }
    }
    
    try {
      overlay.name = `Overlay: ${nodeName}`;
    } catch (e) {
      console.error('[Plugin] Error setting overlay name:', e);
    }
    
    try {
      overlay.visible = true; // Explicitly ensure visibility
    } catch (e) {
      console.error('[Plugin] Error setting overlay visible:', e);
    }
    
    console.log('[Plugin] Created overlay:', overlay.name, 'size:', overlay.width, overlay.height, 'offset:', offsetX, offsetY, 'color:', color);
    return { overlay, offsetX, offsetY };
  } catch (error) {
    console.error('[Plugin] Error in createElementOverlay:', error);
    throw error; // Re-throw to be handled by caller
  }
}

// Clone frame for preview (maintain original size)
function cloneFrameForPreview(frame: FrameNode): FrameNode {
  const cloned = frame.clone();
  // Keep original size - don't scale down
  cloned.name = `${frame.name} (Preview)`;
  // Enable clipping for preview frames (State (Preview) frames should clip content)
  cloned.clipsContent = true;
  return cloned;
}

// Calculate bounding box for all changed elements including overlays
// Returns the bounding box that encompasses all overlays and labels
function calculateElementsBoundingBox(
  nodes: SceneNode[],
  clonedFrame: FrameNode,
  nodeColors: Map<string, RGB>
): { minX: number; minY: number; maxX: number; maxY: number; width: number; height: number } {
  let minX = 0;
  let minY = 0;
  let maxX = clonedFrame.width;
  let maxY = clonedFrame.height;
  
  // Start with frame bounds
  let hasElements = false;
  
  // Calculate bounding box for each element
  for (const node of nodes) {
    const nodeX = 'x' in node ? node.x : 0;
    const nodeY = 'y' in node ? node.y : 0;
    const nodeWidth = 'width' in node ? node.width : 100;
    const nodeHeight = 'height' in node ? node.height : 100;
    
    // Calculate overlay size (10% larger)
    const overlayWidth = nodeWidth * 1.1;
    const overlayHeight = nodeHeight * 1.1;
    
    // Calculate overlay offset (5% on each side to center)
    const offsetX = nodeWidth * 0.05;
    const offsetY = nodeHeight * 0.05;
    
    // Calculate overlay bounds
    const overlayX = nodeX - offsetX;
    const overlayY = nodeY - offsetY;
    const overlayMaxX = overlayX + overlayWidth;
    const overlayMaxY = overlayY + overlayHeight;
    
    // Expand bounding box to include overlay
    if (!hasElements) {
      minX = overlayX;
      minY = overlayY;
      maxX = overlayMaxX;
      maxY = overlayMaxY;
      hasElements = true;
    } else {
      minX = Math.min(minX, overlayX);
      minY = Math.min(minY, overlayY);
      maxX = Math.max(maxX, overlayMaxX);
      maxY = Math.max(maxY, overlayMaxY);
    }
    
    // Include label bounds (label at overlayX + 8, overlayY + 8)
    // Estimate label size: ~60px wide, ~20px tall (will be auto-sized, but estimate for bounds)
    const labelX = overlayX + 8;
    const labelY = overlayY + 8;
    const labelWidth = 60; // Estimated width for label
    const labelHeight = 20; // Estimated height for label
    
    minX = Math.min(minX, labelX);
    minY = Math.min(minY, labelY);
    maxX = Math.max(maxX, labelX + labelWidth);
    maxY = Math.max(maxY, labelY + labelHeight);
  }
  
  // If no elements, return frame bounds
  if (!hasElements) {
    return {
      minX: 0,
      minY: 0,
      maxX: clonedFrame.width,
      maxY: clonedFrame.height,
      width: clonedFrame.width,
      height: clonedFrame.height,
    };
  }
  
  // Calculate width and height
  const width = maxX - minX;
  const height = maxY - minY;
  
  return { minX, minY, maxX, maxY, width, height };
}

// Export timeline as editable Figma layers
async function exportTimelineToFigma(timelineData: TimelineData) {
  console.log('[Plugin] Starting export to Figma...');
  
  if (!timelineData || !timelineData.propertyChanges || timelineData.propertyChanges.length === 0) {
    throw new Error('No timeline data to export');
  }

  console.log('[Plugin] Creating timeline frame with', timelineData.propertyChanges.length, 'property changes');
  console.log('[Plugin] Total duration:', timelineData.totalDuration, 'ms');
  console.log('[Plugin] Property changes:', timelineData.propertyChanges.map(c => ({
    property: c.displayName,
    startTime: c.startTime,
    endTime: c.endTime,
    startPercent: ((c.startTime / timelineData.totalDuration) * 100).toFixed(2) + '%',
    endPercent: ((c.endTime / timelineData.totalDuration) * 100).toFixed(2) + '%'
  })));
  
  // Get original frames from IDs
  const frame1 = figma.getNodeById(timelineData.frame1Id) as FrameNode;
  const frame2 = figma.getNodeById(timelineData.frame2Id) as FrameNode;
  
  if (!frame1 || !frame2) {
    throw new Error('Could not find original frames. Please ensure frames still exist in the document.');
  }
  
  // Group changes by node
  const changesByNode = new Map<string, PropertyChange[]>();
  for (const change of timelineData.propertyChanges) {
    const key = change.layerPath;
    if (!changesByNode.has(key)) {
      changesByNode.set(key, []);
    }
    changesByNode.get(key)!.push(change);
  }
  
  // Generate color palette for nodes
  const nodeColors = generateNodeColorPalette(changesByNode);
  
  console.log('[Plugin] Node colors map size:', nodeColors.size);
  console.log('[Plugin] Nodes to create overlays for:', Array.from(nodeColors.keys()));
  
  // Load font once for all text elements (more efficient)
  // Try Inter first (Figma's default), then fall back to Roboto
  try {
    await figma.loadFontAsync({ family: 'Inter', style: 'Regular' });
    console.log('[Plugin] Inter Regular font loaded');
  } catch (error) {
    console.warn('[Plugin] Could not load Inter, trying Roboto:', error);
    try {
      await figma.loadFontAsync({ family: 'Roboto', style: 'Regular' });
      console.log('[Plugin] Roboto Regular font loaded');
    } catch (error2) {
      console.error('[Plugin] Could not load any font:', error2);
      throw new Error('Failed to load font. Please ensure fonts are available in Figma.');
    }
  }
  
  // Also load Bold for node headers
  try {
    await figma.loadFontAsync({ family: 'Inter', style: 'Bold' });
  } catch (error) {
    try {
      await figma.loadFontAsync({ family: 'Roboto', style: 'Bold' });
    } catch (error2) {
      // If Bold fails, Regular will be used
      console.warn('[Plugin] Could not load Bold font, using Regular');
    }
  }
  
  // Create main timeline frame with autolayout
  const timelineFrame = figma.createFrame();
  timelineFrame.name = 'Animation Timeline';
  timelineFrame.layoutMode = 'VERTICAL';
  timelineFrame.layoutSizingHorizontal = 'HUG';
  timelineFrame.layoutSizingVertical = 'HUG';
  timelineFrame.paddingTop = 20;
  timelineFrame.paddingBottom = 40;
  timelineFrame.paddingLeft = 24;
  timelineFrame.paddingRight = 24;
  // Background color: #E1E1E1 (RGB: 225/255 = 0.882)
  timelineFrame.fills = [{ type: 'SOLID', color: { r: 0.882, g: 0.882, b: 0.882 } }];
  
  console.log('[Plugin] Timeline frame created with autolayout');
  
  // Create frame previews container (horizontal autolayout)
  const previewsContainer = figma.createFrame();
  previewsContainer.name = 'Frame Previews';
  previewsContainer.layoutMode = 'HORIZONTAL';
  previewsContainer.paddingTop = 20;
  previewsContainer.paddingBottom = 20;
  previewsContainer.paddingLeft = 20;
  previewsContainer.paddingRight = 20;
  previewsContainer.itemSpacing = 40;
  previewsContainer.fills = [];
  previewsContainer.clipsContent = false; // Disable clipping to show elements outside frame bounds
  timelineFrame.appendChild(previewsContainer);
  previewsContainer.layoutSizingHorizontal = 'FILL';
  previewsContainer.layoutSizingVertical = 'HUG';
  
  // Clone and prepare start frame (maintain original sizes)
  const clonedFrame1 = cloneFrameForPreview(frame1);
  const clonedFrame2 = cloneFrameForPreview(frame2);
  
  console.log('[Plugin] Cloned frames created:', clonedFrame1.name, clonedFrame2.name);
  console.log('[Plugin] Cloned frame1 size:', clonedFrame1.width, 'x', clonedFrame1.height);
  console.log('[Plugin] Cloned frame2 size:', clonedFrame2.width, 'x', clonedFrame2.height);
  
  // Debug: Log available layer paths in cloned frames
  const clonedFrame1Paths = getAllLayerPathsInFrame(clonedFrame1);
  const clonedFrame2Paths = getAllLayerPathsInFrame(clonedFrame2);
  console.log('[Plugin] Available paths in clonedFrame1:', clonedFrame1Paths);
  console.log('[Plugin] Available paths in clonedFrame2:', clonedFrame2Paths);
  
  // Create labels for frames
  const startLabel = figma.createText();
  startLabel.characters = 'Start';
  startLabel.fontSize = 12;
  startLabel.fills = [{ type: 'SOLID', color: { r: 0.3, g: 0.3, b: 0.3 } }];
  
  const endLabel = figma.createText();
  endLabel.characters = 'End';
  endLabel.fontSize = 12;
  endLabel.fills = [{ type: 'SOLID', color: { r: 0.3, g: 0.3, b: 0.3 } }];
  
  // Calculate bounding boxes for all changed elements (before creating overlays)
  // Collect nodes that need overlays for both frames
  const startFrameNodes: SceneNode[] = [];
  const endFrameNodes: SceneNode[] = [];
  
  for (const [layerPath, color] of nodeColors) {
    let node1 = findNodeByLayerPath(clonedFrame1, layerPath);
    let node2 = findNodeByLayerPath(clonedFrame2, layerPath);
    
    // Fallback: If path-based search fails, try finding by node name only
    if (!node1 || !node2) {
      const pathParts = layerPath.split('/');
      const nodeName = pathParts[pathParts.length - 1];
      const cleanNodeName = nodeName.replace(/\[\d+\]$/, '');
      
      if (!node1) {
        node1 = findNodeByName(clonedFrame1, cleanNodeName);
      }
      
      if (!node2) {
        node2 = findNodeByName(clonedFrame2, cleanNodeName);
      }
    }
    
    if (node1) {
      startFrameNodes.push(node1);
    }
    if (node2) {
      endFrameNodes.push(node2);
    }
  }
  
  // Calculate bounding boxes for start and end frames
  const startBoundingBox = calculateElementsBoundingBox(startFrameNodes, clonedFrame1, nodeColors);
  const endBoundingBox = calculateElementsBoundingBox(endFrameNodes, clonedFrame2, nodeColors);
  
  console.log('[Plugin] Start frame bounding box:', startBoundingBox);
  console.log('[Plugin] End frame bounding box:', endBoundingBox);
  
  // Create overlay containers with calculated bounding box sizes
  const startOverlayContainer = figma.createFrame();
  startOverlayContainer.name = 'Start Overlays';
  startOverlayContainer.resize(startBoundingBox.width, startBoundingBox.height);
  startOverlayContainer.fills = [];
  startOverlayContainer.clipsContent = false; // Allow overlays to extend beyond if needed
  startOverlayContainer.visible = true; // Explicitly ensure visibility
  // No layout mode - overlays will be absolutely positioned
  console.log('[Plugin] Created start overlay container:', startOverlayContainer.width, 'x', startOverlayContainer.height);
  
  const endOverlayContainer = figma.createFrame();
  endOverlayContainer.name = 'End Overlays';
  endOverlayContainer.resize(endBoundingBox.width, endBoundingBox.height);
  endOverlayContainer.fills = [];
  endOverlayContainer.clipsContent = false;
  endOverlayContainer.visible = true; // Explicitly ensure visibility
  // No layout mode - overlays will be absolutely positioned
  console.log('[Plugin] Created end overlay container:', endOverlayContainer.width, 'x', endOverlayContainer.height);
  
  // Create overlays for each changed element and position them absolutely above frames
  let overlayCount = 0;
  let nodesNotFound = 0;
  let overlayErrors = 0;
  
  for (const [layerPath, color] of nodeColors) {
    try {
      console.log('[Plugin] Processing layerPath:', layerPath, 'color:', color);
    
    let node1 = findNodeByLayerPath(clonedFrame1, layerPath);
    let node2 = findNodeByLayerPath(clonedFrame2, layerPath);
    
    // Fallback: If path-based search fails, try finding by node name only
    if (!node1 || !node2) {
      // Extract node name from path (last segment)
      const pathParts = layerPath.split('/');
      const nodeName = pathParts[pathParts.length - 1];
      // Remove index suffix if present (e.g., "Node[0]" -> "Node")
      const cleanNodeName = nodeName.replace(/\[\d+\]$/, '');
      
      if (!node1) {
        console.warn('[Plugin] Could not find node1 by path:', layerPath, '- trying by name:', cleanNodeName);
        node1 = findNodeByName(clonedFrame1, cleanNodeName);
        if (node1) {
          console.log('[Plugin] Found node1 by name fallback:', node1.name);
        } else {
          console.error('[Plugin] Could not find node1 by path or name:', layerPath);
          nodesNotFound++;
        }
      }
      
      if (!node2) {
        console.warn('[Plugin] Could not find node2 by path:', layerPath, '- trying by name:', cleanNodeName);
        node2 = findNodeByName(clonedFrame2, cleanNodeName);
        if (node2) {
          console.log('[Plugin] Found node2 by name fallback:', node2.name);
        } else {
          console.error('[Plugin] Could not find node2 by path or name:', layerPath);
          nodesNotFound++;
        }
      }
    }
    
    if (node1) {
      try {
        // Safely read node properties (handle potential read-only issues)
        const nodeX = 'x' in node1 ? node1.x : 0;
        const nodeY = 'y' in node1 ? node1.y : 0;
        const nodeWidth = 'width' in node1 ? node1.width : 100;
        const nodeHeight = 'height' in node1 ? node1.height : 100;
        
        console.log('[Plugin] Creating overlay for node1:', node1.name, 'at', nodeX, nodeY, 'size', nodeWidth, nodeHeight);
        const { overlay: overlay1, offsetX, offsetY } = createElementOverlay(node1, color);
        
        // Position relative to overlay container, offset to center the larger overlay on the element
        // Overlay is 10% larger, so we offset by 5% (half of 10%) to center it
        // Adjust position relative to bounding box origin (startBoundingBox.minX, startBoundingBox.minY)
        const overlayX = nodeX - offsetX - startBoundingBox.minX;
        const overlayY = nodeY - offsetY - startBoundingBox.minY;
        
        // Set properties individually with try-catch for each
        try {
          overlay1.x = overlayX;
        } catch (e) {
          console.error('[Plugin] Error setting overlay1.x:', e);
        }
        try {
          overlay1.y = overlayY;
        } catch (e) {
          console.error('[Plugin] Error setting overlay1.y:', e);
        }
        try {
          overlay1.visible = true; // Explicitly ensure visibility
        } catch (e) {
          console.error('[Plugin] Error setting overlay1.visible:', e);
        }
        
        try {
          startOverlayContainer.appendChild(overlay1);
          overlayCount++;
          console.log('[Plugin] Overlay1 appended to startOverlayContainer at', overlayX, overlayY, 'with offset', offsetX, offsetY, 'container now has', startOverlayContainer.children.length, 'children');
          
          // Create and position label at top-left of overlay with 8px offset
          // Position is already adjusted for bounding box offset
          try {
            const label1 = await createOverlayLabel(node1.name, color);
            // Position label at top-left of overlay with 8px offset (already adjusted for bounding box)
            label1.x = overlayX + 8;
            label1.y = overlayY + 8;
            label1.visible = true;
            startOverlayContainer.appendChild(label1);
            console.log('[Plugin] Label1 created and appended at', label1.x, label1.y, 'size:', label1.width, 'x', label1.height);
          } catch (labelError) {
            console.error('[Plugin] Error creating overlay label1:', labelError);
            // Continue even if label creation fails
          }
        } catch (e) {
          console.error('[Plugin] Error appending overlay1 to container:', e);
          throw e; // Re-throw to be caught by outer try-catch
        }
      } catch (error) {
        console.error('[Plugin] Error creating overlay for node1:', error);
        // Continue with other nodes instead of stopping entirely
      }
    } else {
      console.warn('[Plugin] Skipping overlay for node1 - node not found for path:', layerPath);
    }
    
    if (node2) {
      try {
        // Safely read node properties (handle potential read-only issues)
        const nodeX = 'x' in node2 ? node2.x : 0;
        const nodeY = 'y' in node2 ? node2.y : 0;
        const nodeWidth = 'width' in node2 ? node2.width : 100;
        const nodeHeight = 'height' in node2 ? node2.height : 100;
        
        console.log('[Plugin] Creating overlay for node2:', node2.name, 'at', nodeX, nodeY, 'size', nodeWidth, nodeHeight);
        const { overlay: overlay2, offsetX, offsetY } = createElementOverlay(node2, color);
        
        // Position relative to overlay container, offset to center the larger overlay on the element
        // Overlay is 10% larger, so we offset by 5% (half of 10%) to center it
        // Adjust position relative to bounding box origin (endBoundingBox.minX, endBoundingBox.minY)
        const overlayX = nodeX - offsetX - endBoundingBox.minX;
        const overlayY = nodeY - offsetY - endBoundingBox.minY;
        
        // Set properties individually with try-catch for each
        try {
          overlay2.x = overlayX;
        } catch (e) {
          console.error('[Plugin] Error setting overlay2.x:', e);
        }
        try {
          overlay2.y = overlayY;
        } catch (e) {
          console.error('[Plugin] Error setting overlay2.y:', e);
        }
        try {
          overlay2.visible = true; // Explicitly ensure visibility
        } catch (e) {
          console.error('[Plugin] Error setting overlay2.visible:', e);
        }
        
        try {
          endOverlayContainer.appendChild(overlay2);
          overlayCount++;
          console.log('[Plugin] Overlay2 appended to endOverlayContainer at', overlayX, overlayY, 'with offset', offsetX, offsetY, 'container now has', endOverlayContainer.children.length, 'children');
          
          // Create and position label at top-left of overlay with 8px offset
          // Position is already adjusted for bounding box offset
          try {
            const label2 = await createOverlayLabel(node2.name, color);
            // Position label at top-left of overlay with 8px offset (already adjusted for bounding box)
            label2.x = overlayX + 8;
            label2.y = overlayY + 8;
            label2.visible = true;
            endOverlayContainer.appendChild(label2);
            console.log('[Plugin] Label2 created and appended at', label2.x, label2.y, 'size:', label2.width, 'x', label2.height);
          } catch (labelError) {
            console.error('[Plugin] Error creating overlay label2:', labelError);
            // Continue even if label creation fails
          }
        } catch (e) {
          console.error('[Plugin] Error appending overlay2 to container:', e);
          throw e; // Re-throw to be caught by outer try-catch
        }
      } catch (error) {
        console.error('[Plugin] Error creating overlay for node2:', error);
        // Continue with other nodes instead of stopping entirely
      }
    } else {
      console.warn('[Plugin] Skipping overlay for node2 - node not found for path:', layerPath);
    }
    } catch (loopError) {
      console.error('[Plugin] Error in overlay creation loop for layerPath:', layerPath, 'error:', loopError);
      overlayErrors++;
      // Continue with next node instead of stopping entire export
    }
  }
  
  console.log('[Plugin] Created', overlayCount, 'overlays total');
  console.log('[Plugin] Nodes not found:', nodesNotFound);
  console.log('[Plugin] Overlay errors:', overlayErrors);
  console.log('[Plugin] Start overlay container children count:', startOverlayContainer.children.length);
  console.log('[Plugin] End overlay container children count:', endOverlayContainer.children.length);
  
  // Overlay containers are now sized to bounding boxes (which may be larger than frame)
  // No need to resize them back to frame size - they should accommodate all elements
  console.log('[Plugin] Start overlay container final size:', startOverlayContainer.width, 'x', startOverlayContainer.height, '(frame:', clonedFrame1.width, 'x', clonedFrame1.height, ')');
  console.log('[Plugin] End overlay container final size:', endOverlayContainer.width, 'x', endOverlayContainer.height, '(frame:', clonedFrame2.width, 'x', clonedFrame2.height, ')');
  
  // Calculate unified Y offset to align preview frames at the same Y position
  // Use the maximum minY offset so both preview frames align at the top
  const unifiedPreviewOffsetY = Math.max(-startBoundingBox.minY, -endBoundingBox.minY);
  console.log('[Plugin] Unified preview Y offset:', unifiedPreviewOffsetY, '(start minY:', startBoundingBox.minY, ', end minY:', endBoundingBox.minY, ')');
  
  // Calculate frame offsets (will be used for wrapper size calculation)
  const startFrameOffsetX = -startBoundingBox.minX;
  const startFrameOffsetY = unifiedPreviewOffsetY;
  const endFrameOffsetX = -endBoundingBox.minX;
  const endFrameOffsetY = unifiedPreviewOffsetY;
  
  // Calculate wrapper sizes accounting for both overlay container and preview frame positions
  // Wrapper must accommodate all content, including negative positions
  // For width: find leftmost and rightmost points, then calculate total width
  // Leftmost: min(0, previewX) - where 0 is overlay container left edge
  // Rightmost: max(overlayWidth, previewX + previewWidth)
  // Wrapper width = rightmost - leftmost
  const startLeftmostX = Math.min(0, startFrameOffsetX);
  const startRightmostX = Math.max(
    startBoundingBox.width, // Overlay container right edge
    startFrameOffsetX + clonedFrame1.width // Preview frame right edge
  );
  const startWrapperWidth = startRightmostX - startLeftmostX;
  
  const startBottommostY = Math.max(
    startBoundingBox.height, // Overlay container bottom edge
    startFrameOffsetY + clonedFrame1.height // Preview frame bottom edge
  );
  const startWrapperHeight = startBottommostY - Math.min(0, startFrameOffsetY);
  
  const endLeftmostX = Math.min(0, endFrameOffsetX);
  const endRightmostX = Math.max(
    endBoundingBox.width, // Overlay container right edge
    endFrameOffsetX + clonedFrame2.width // Preview frame right edge
  );
  const endWrapperWidth = endRightmostX - endLeftmostX;
  
  const endBottommostY = Math.max(
    endBoundingBox.height, // Overlay container bottom edge
    endFrameOffsetY + clonedFrame2.height // Preview frame bottom edge
  );
  const endWrapperHeight = endBottommostY - Math.min(0, endFrameOffsetY);
  
  // Calculate unified left offset to ensure both wrappers align content correctly
  // We need to adjust frame positions within wrappers to account for unified size
  const unifiedLeftmostX = Math.min(startLeftmostX, endLeftmostX);
  const unifiedRightmostX = Math.max(startRightmostX, endRightmostX);
  
  // Recalculate wrapper width using unified leftmost/rightmost points
  // This ensures both wrappers have the same size and content alignment
  const unifiedWrapperWidth = unifiedRightmostX - unifiedLeftmostX;
  const unifiedWrapperHeight = Math.max(startWrapperHeight, endWrapperHeight);
  
  // Adjust frame positions to account for unified leftmost point
  const startFrameAdjustedX = startFrameOffsetX - unifiedLeftmostX;
  const endFrameAdjustedX = endFrameOffsetX - unifiedLeftmostX;
  
  console.log('[Plugin] Start wrapper calculated size:', startWrapperWidth, 'x', startWrapperHeight, '(leftmost:', startLeftmostX, ', rightmost:', startRightmostX, ', overlay:', startBoundingBox.width, 'x', startBoundingBox.height, ', preview at', startFrameOffsetX, startFrameOffsetY, 'size', clonedFrame1.width, 'x', clonedFrame1.height, ')');
  console.log('[Plugin] End wrapper calculated size:', endWrapperWidth, 'x', endWrapperHeight, '(leftmost:', endLeftmostX, ', rightmost:', endRightmostX, ', overlay:', endBoundingBox.width, 'x', endBoundingBox.height, ', preview at', endFrameOffsetX, endFrameOffsetY, 'size', clonedFrame2.width, 'x', clonedFrame2.height, ')');
  console.log('[Plugin] Unified wrapper size:', unifiedWrapperWidth, 'x', unifiedWrapperHeight, '(unified leftmost:', unifiedLeftmostX, ')');
  console.log('[Plugin] Adjusted frame X positions: start:', startFrameAdjustedX, ', end:', endFrameAdjustedX);
  
  // Create frame containers with labels and overlays
  const startFrameContainer = figma.createFrame();
  startFrameContainer.name = 'Start Frame';
  startFrameContainer.layoutMode = 'VERTICAL';
  startFrameContainer.layoutSizingHorizontal = 'HUG';
  startFrameContainer.layoutSizingVertical = 'HUG';
  startFrameContainer.itemSpacing = 8;
  startFrameContainer.fills = [];
  startFrameContainer.clipsContent = false; // Disable clipping to show elements outside frame bounds
  startFrameContainer.appendChild(startLabel);
  
  // Create wrapper frame to hold overlay container and cloned frame in same position
  // Resize wrapper to unified size (max of both bounding boxes) for comparison
  const startFrameWrapper = figma.createFrame();
  startFrameWrapper.name = 'Start Frame Wrapper';
  startFrameWrapper.resize(unifiedWrapperWidth, unifiedWrapperHeight);
  startFrameWrapper.fills = [];
  startFrameWrapper.clipsContent = false; // Important: allow overlays to be visible
  startFrameWrapper.visible = true; // Explicitly ensure visibility
  // No layout mode - children will be absolutely positioned on top of each other
  console.log('[Plugin] Created start frame wrapper:', startFrameWrapper.width, 'x', startFrameWrapper.height, '(unified size, original frame:', clonedFrame1.width, 'x', clonedFrame1.height, ')');
  
  // Frame offsets already calculated above for wrapper size calculation
  // Use adjusted X position to account for unified leftmost point
  // Append cloned frame with offset - Y position is unified for alignment
  clonedFrame1.x = startFrameAdjustedX;
  clonedFrame1.y = startFrameOffsetY;
  clonedFrame1.visible = true;
  startFrameWrapper.appendChild(clonedFrame1);
  console.log('[Plugin] Cloned frame1 appended to wrapper at', clonedFrame1.x, clonedFrame1.y, 'wrapper now has', startFrameWrapper.children.length, 'children');
  
  // Append overlay container - adjust Y position to align with preview frame
  // X position: 0 (aligned with bounding box origin)
  // Y position: adjust to account for unified preview offset so overlays align with preview frame
  // Only append if it has children (overlays were created)
  if (startOverlayContainer.children.length > 0) {
    // Adjust X to account for unified leftmost point (overlay container always starts at 0 relative to bounding box)
    startOverlayContainer.x = -unifiedLeftmostX;
    // Adjust Y to account for difference between unified offset and bounding box minY
    // This ensures overlays align with preview frame elements
    startOverlayContainer.y = unifiedPreviewOffsetY + startBoundingBox.minY;
    startOverlayContainer.visible = true;
    startFrameWrapper.appendChild(startOverlayContainer);
    console.log('[Plugin] Start overlay container appended to wrapper at', startOverlayContainer.x, startOverlayContainer.y, 'wrapper now has', startFrameWrapper.children.length, 'children');
  } else {
    console.warn('[Plugin] Start overlay container is empty, not appending to wrapper');
  }
  
  console.log('[Plugin] Start frame wrapper final structure:');
  console.log('[Plugin]   - Size:', startFrameWrapper.width, 'x', startFrameWrapper.height);
  console.log('[Plugin]   - Children count:', startFrameWrapper.children.length);
  console.log('[Plugin]   - clipsContent:', startFrameWrapper.clipsContent);
  console.log('[Plugin]   - visible:', startFrameWrapper.visible);
  for (let i = 0; i < startFrameWrapper.children.length; i++) {
    const child = startFrameWrapper.children[i];
    console.log('[Plugin]   - Child', i + ':', child.name, 'type:', child.type, 'at', child.x, child.y, 'size:', (child as any).width || 'N/A', 'x', (child as any).height || 'N/A', 'children:', ('children' in child ? child.children.length : 0));
  }
  
  startFrameContainer.appendChild(startFrameWrapper);
  // Set layout sizing after appending (required for auto-layout children)
  clonedFrame1.layoutSizingHorizontal = 'FIXED';
  clonedFrame1.layoutSizingVertical = 'FIXED';
  startFrameWrapper.layoutSizingHorizontal = 'FIXED';
  startFrameWrapper.layoutSizingVertical = 'FIXED';
  
  const endFrameContainer = figma.createFrame();
  endFrameContainer.name = 'End Frame';
  endFrameContainer.layoutMode = 'VERTICAL';
  endFrameContainer.layoutSizingHorizontal = 'HUG';
  endFrameContainer.layoutSizingVertical = 'HUG';
  endFrameContainer.itemSpacing = 8;
  endFrameContainer.fills = [];
  endFrameContainer.clipsContent = false; // Disable clipping to show elements outside frame bounds
  endFrameContainer.appendChild(endLabel);
  
  // Create wrapper frame to hold overlay container and cloned frame in same position
  // Resize wrapper to unified size (max of both bounding boxes) for comparison
  const endFrameWrapper = figma.createFrame();
  endFrameWrapper.name = 'End Frame Wrapper';
  endFrameWrapper.resize(unifiedWrapperWidth, unifiedWrapperHeight);
  endFrameWrapper.fills = [];
  endFrameWrapper.clipsContent = false; // Important: allow overlays to be visible
  endFrameWrapper.visible = true; // Explicitly ensure visibility
  // No layout mode - children will be absolutely positioned on top of each other
  console.log('[Plugin] Created end frame wrapper:', endFrameWrapper.width, 'x', endFrameWrapper.height, '(unified size, original frame:', clonedFrame2.width, 'x', clonedFrame2.height, ')');
  
  // Frame offsets already calculated above for wrapper size calculation
  // Use adjusted X position to account for unified leftmost point
  // Append cloned frame with offset - Y position is unified for alignment
  clonedFrame2.x = endFrameAdjustedX;
  clonedFrame2.y = endFrameOffsetY;
  clonedFrame2.visible = true;
  endFrameWrapper.appendChild(clonedFrame2);
  console.log('[Plugin] Cloned frame2 appended to wrapper at', clonedFrame2.x, clonedFrame2.y, 'wrapper now has', endFrameWrapper.children.length, 'children');
  
  // Append overlay container - adjust Y position to align with preview frame
  // X position: 0 (aligned with bounding box origin)
  // Y position: adjust to account for unified preview offset so overlays align with preview frame
  // Only append if it has children (overlays were created)
  if (endOverlayContainer.children.length > 0) {
    // Adjust X to account for unified leftmost point (overlay container always starts at 0 relative to bounding box)
    endOverlayContainer.x = -unifiedLeftmostX;
    // Adjust Y to account for difference between unified offset and bounding box minY
    // This ensures overlays align with preview frame elements
    endOverlayContainer.y = unifiedPreviewOffsetY + endBoundingBox.minY;
    endOverlayContainer.visible = true;
    endFrameWrapper.appendChild(endOverlayContainer);
    console.log('[Plugin] End overlay container appended to wrapper at', endOverlayContainer.x, endOverlayContainer.y, 'wrapper now has', endFrameWrapper.children.length, 'children');
  } else {
    console.warn('[Plugin] End overlay container is empty, not appending to wrapper');
  }
  
  console.log('[Plugin] End frame wrapper final structure:');
  console.log('[Plugin]   - Size:', endFrameWrapper.width, 'x', endFrameWrapper.height);
  console.log('[Plugin]   - Children count:', endFrameWrapper.children.length);
  console.log('[Plugin]   - clipsContent:', endFrameWrapper.clipsContent);
  console.log('[Plugin]   - visible:', endFrameWrapper.visible);
  for (let i = 0; i < endFrameWrapper.children.length; i++) {
    const child = endFrameWrapper.children[i];
    console.log('[Plugin]   - Child', i + ':', child.name, 'type:', child.type, 'at', child.x, child.y, 'size:', (child as any).width || 'N/A', 'x', (child as any).height || 'N/A', 'children:', ('children' in child ? child.children.length : 0));
  }
  
  endFrameContainer.appendChild(endFrameWrapper);
  // Set layout sizing after appending (required for auto-layout children)
  clonedFrame2.layoutSizingHorizontal = 'FIXED';
  clonedFrame2.layoutSizingVertical = 'FIXED';
  endFrameWrapper.layoutSizingHorizontal = 'FIXED';
  endFrameWrapper.layoutSizingVertical = 'FIXED';
  
  previewsContainer.appendChild(startFrameContainer);
  previewsContainer.appendChild(endFrameContainer);
  
  // Constants for layout
  const PROPERTY_DETAILS_WIDTH = 220; // Fixed width for property details (name + values)
  const TIMELINE_WIDTH = 2000; // Fixed timeline width for maintaining timing fidelity
  const ITEM_SPACING = 16; // Spacing between property details and timeline
  
  // Create grid/ruler section
  const gridSection = figma.createFrame();
  gridSection.name = 'Timeline Grid';
  gridSection.layoutMode = 'VERTICAL';
  gridSection.paddingTop = 20;
  gridSection.paddingBottom = 20;
  gridSection.fills = [];
  timelineFrame.appendChild(gridSection);
  gridSection.layoutSizingHorizontal = 'FILL';
  gridSection.layoutSizingVertical = 'HUG';
  
  const gridY = 0;
  const gridLabelHeight = 20;
  
  // Create grid labels container with fixed width (TIMELINE_WIDTH) and 12px left margin
  const gridLabelsContainer = figma.createFrame();
  gridLabelsContainer.name = 'Grid Labels';
  gridLabelsContainer.layoutMode = 'HORIZONTAL';
  gridLabelsContainer.fills = [];
  gridSection.appendChild(gridLabelsContainer);
  gridLabelsContainer.layoutSizingHorizontal = 'FIXED';
  gridLabelsContainer.layoutSizingVertical = 'HUG';
  // Set fixed width to TIMELINE_WIDTH and add 12px left margin to match node group padding
  gridLabelsContainer.resize(TIMELINE_WIDTH, gridLabelsContainer.height);
  gridLabelsContainer.paddingLeft = 12; // Match nodeGroupBackground.paddingLeft
  
  // Add spacer to match property details width at the start of grid labels
  const gridSpacer = figma.createFrame();
  gridSpacer.fills = [];
  gridLabelsContainer.appendChild(gridSpacer);
  gridSpacer.layoutSizingHorizontal = 'FIXED';
  gridSpacer.layoutSizingVertical = 'FILL'; // Use FILL for spacer in horizontal layout
  gridSpacer.resize(PROPERTY_DETAILS_WIDTH + ITEM_SPACING, gridSpacer.height);
  
  // Store grid tick positions for vertical lines (calculated during label creation)
  const gridTickPositions: number[] = [];
  
  // Draw grid labels - always show 6 ticks (i = 0 to 5)
  const numGridTicks = 5; // 0 to 5 = 6 ticks total
  for (let i = 0; i <= numGridTicks; i++) {
    const time = (i / numGridTicks) * timelineData.totalDuration;
    
    // Calculate x position for this tick (for vertical lines later)
    const xPosition = PROPERTY_DETAILS_WIDTH + ITEM_SPACING + 12 + (i / numGridTicks) * TIMELINE_WIDTH;
    gridTickPositions.push(xPosition);
    
    // Grid label
    const gridLabel = figma.createText();
    gridLabel.characters = `${Math.round(time)}ms`;
    gridLabel.fontSize = 10;
    gridLabel.fills = [{ type: 'SOLID', color: { r: 0.5, g: 0.5, b: 0.5 } }];
    gridLabelsContainer.appendChild(gridLabel);
    
    // Add spacer between labels (except last)
    if (i < numGridTicks) {
      const spacer = figma.createFrame();
      spacer.fills = [];
      gridLabelsContainer.appendChild(spacer);
      spacer.layoutSizingHorizontal = 'FILL';
      spacer.layoutSizingVertical = 'FILL'; // Spacers should fill, not hug
    }
  }
  
  // Create timeline baseline
  const timelineBaseline = figma.createRectangle();
  timelineBaseline.resize(TIMELINE_WIDTH, 1);
  timelineBaseline.x = PROPERTY_DETAILS_WIDTH + ITEM_SPACING + 12; // Add 12px to match node group padding
  timelineBaseline.y = 0;
  timelineBaseline.fills = [{ type: 'SOLID', color: { r: 0.7, g: 0.7, b: 0.7 } }];
  gridSection.appendChild(timelineBaseline);

  // Create node groups container
  const nodeGroupsContainer = figma.createFrame();
  nodeGroupsContainer.name = 'Node Groups';
  nodeGroupsContainer.layoutMode = 'VERTICAL';
  nodeGroupsContainer.itemSpacing = 24;
  nodeGroupsContainer.fills = [];
  timelineFrame.appendChild(nodeGroupsContainer);
  nodeGroupsContainer.layoutSizingHorizontal = 'FILL';
  nodeGroupsContainer.layoutSizingVertical = 'HUG';
  
  // Sort nodes by layer name for consistent display
  const sortedNodes = Array.from(changesByNode.entries()).sort((a, b) => {
    return a[1][0].layerName.localeCompare(b[1][0].layerName);
  });

  // Create timeline elements
  for (const [nodePath, changes] of sortedNodes) {
    const nodeName = changes[0].layerName;
    const nodeColor = nodeColors.get(nodePath) || { r: 0.5, g: 0.5, b: 0.5 };
    
    // Create node group background container with autolayout
    const nodeGroupBackground = figma.createFrame();
    nodeGroupBackground.name = `Node Group: ${nodeName}`;
    nodeGroupBackground.layoutMode = 'VERTICAL';
    nodeGroupBackground.paddingTop = 12;
    nodeGroupBackground.paddingBottom = 12;
    nodeGroupBackground.paddingLeft = 12;
    nodeGroupBackground.paddingRight = 12;
    nodeGroupBackground.itemSpacing = 8;
    nodeGroupBackground.fills = [{ type: 'SOLID', color: { r: 0.98, g: 0.98, b: 0.98 } }];
    nodeGroupBackground.strokes = [{ type: 'SOLID', color: { r: 0.9, g: 0.9, b: 0.9 } }];
    nodeGroupBackground.strokeWeight = 1;
    nodeGroupBackground.cornerRadius = 8;
    // Append first, then set layout sizing (parent must have autolayout)
    nodeGroupsContainer.appendChild(nodeGroupBackground);
    nodeGroupBackground.layoutSizingHorizontal = 'FILL';
    nodeGroupBackground.layoutSizingVertical = 'HUG';
    
    // Create node header container (horizontal layout for circle + name)
    const nodeHeader = figma.createFrame();
    nodeHeader.name = 'Node Header';
    nodeHeader.layoutMode = 'HORIZONTAL';
    nodeHeader.itemSpacing = 8;
    nodeHeader.fills = [];
    nodeGroupBackground.appendChild(nodeHeader);
    nodeHeader.layoutSizingHorizontal = 'FILL';
    nodeHeader.layoutSizingVertical = 'HUG';
    
    // Create colored circle
    const colorCircle = figma.createEllipse();
    colorCircle.resize(16, 16);
    colorCircle.fills = [{ type: 'SOLID', color: nodeColor }];
    colorCircle.strokes = [{ type: 'SOLID', color: { r: 0.8, g: 0.8, b: 0.8 } }];
    colorCircle.strokeWeight = 1;
    nodeHeader.appendChild(colorCircle);
    
    // Create node label
    const nodeLabel = figma.createText();
    nodeLabel.characters = nodeName;
    nodeLabel.fontSize = 15;
    nodeLabel.fills = [{ type: 'SOLID', color: { r: 0.15, g: 0.15, b: 0.15 } }];
    nodeHeader.appendChild(nodeLabel);
    
    // Add spacer to push separator to right
    const headerSpacer = figma.createFrame();
    headerSpacer.fills = [];
    nodeHeader.appendChild(headerSpacer);
    headerSpacer.layoutSizingHorizontal = 'FILL';
    headerSpacer.layoutSizingVertical = 'FILL'; // Spacers should fill, not hug
    
    // Add separator line under node name (wrap in frame for autolayout)
    const separatorContainer = figma.createFrame();
    separatorContainer.name = 'Separator';
    separatorContainer.resize(100, 1);
    separatorContainer.fills = [];
    nodeGroupBackground.appendChild(separatorContainer);
    separatorContainer.layoutSizingHorizontal = 'FILL';
    // Fixed height container - don't set vertical sizing (or use FIXED if needed)
    
    const separatorLine = figma.createRectangle();
    separatorLine.resize(100, 1);
    separatorLine.fills = [{ type: 'SOLID', color: { r: 0.85, g: 0.85, b: 0.85 } }];
    separatorContainer.appendChild(separatorLine);

    // Sort properties within each node by display name
    const sortedChanges = [...changes].sort((a, b) => {
      return a.displayName.localeCompare(b.displayName);
    });

    // Create property rows container
    const propertiesContainer = figma.createFrame();
    propertiesContainer.name = 'Properties';
    propertiesContainer.layoutMode = 'VERTICAL';
    propertiesContainer.itemSpacing = 12;
    propertiesContainer.fills = [];
    nodeGroupBackground.appendChild(propertiesContainer);
    propertiesContainer.layoutSizingHorizontal = 'FILL';
    propertiesContainer.layoutSizingVertical = 'HUG';

    // Create property rows
    for (const change of sortedChanges) {
      // Create property row container (horizontal: info | timeline)
      const propertyRow = figma.createFrame();
      propertyRow.name = `Property: ${change.displayName}`;
      propertyRow.layoutMode = 'HORIZONTAL';
      propertyRow.itemSpacing = ITEM_SPACING;
      propertyRow.fills = [];
      propertiesContainer.appendChild(propertyRow);
      propertyRow.layoutSizingHorizontal = 'FILL';
      propertyRow.layoutSizingVertical = 'HUG';
      
      // Left side: Property info container (fixed width)
      const propertyInfoContainer = figma.createFrame();
      propertyInfoContainer.name = 'Property Info';
      propertyInfoContainer.layoutMode = 'VERTICAL';
      propertyInfoContainer.itemSpacing = 4;
      propertyInfoContainer.fills = [];
      propertyRow.appendChild(propertyInfoContainer);
      // Set layout sizing after appending (required for autolayout)
      propertyInfoContainer.layoutSizingHorizontal = 'FIXED';
      propertyInfoContainer.layoutSizingVertical = 'HUG';
      propertyInfoContainer.resize(PROPERTY_DETAILS_WIDTH, propertyInfoContainer.height);
      
      // Property name label
      const propertyLabel = figma.createText();
      propertyLabel.characters = change.displayName;
      propertyLabel.fontSize = 12;
      propertyLabel.fills = [{ type: 'SOLID', color: { r: 0.3, g: 0.3, b: 0.3 } }];
      propertyInfoContainer.appendChild(propertyLabel);

      // Value display with arrow - format as "start → end"
      let valueDisplayText = '';
      
      // For fill color properties, always show hex codes
      if (change.property === 'fillColor' && change.startValueHex && change.endValueHex) {
        // Use hex codes for fill colors
        valueDisplayText = `${change.startValueHex} → ${change.endValueHex}`;
      } else {
        // Use numeric values for other properties
        valueDisplayText = `${formatValue(change.startValue)} → ${formatValue(change.endValue)}`;
      }
      
      // Value label
      const valueLabel = figma.createText();
      valueLabel.characters = valueDisplayText;
      valueLabel.fontSize = 10;
      valueLabel.fills = [{ type: 'SOLID', color: { r: 0.5, g: 0.5, b: 0.5 } }];
      propertyInfoContainer.appendChild(valueLabel);
      
      // Right side: Timeline container (no autolayout - uses absolute positioning)
      const timelineContainer = figma.createFrame();
      timelineContainer.name = 'Timeline';
      timelineContainer.resize(TIMELINE_WIDTH, 50); // Fixed height: track(3) + spacing(1) + bar(30) + spacing(4) + labels(12) = ~50px
      timelineContainer.fills = [];
      timelineContainer.clipsContent = false;
      propertyRow.appendChild(timelineContainer);
      timelineContainer.layoutSizingHorizontal = 'FILL';
      // Don't set layoutSizingVertical since we're using fixed height and absolute positioning

      // Timeline track (background line) - positioned absolutely
      const track = figma.createRectangle();
      track.resize(TIMELINE_WIDTH, 3);
      track.x = 0;
      track.y = 0;
      track.fills = [{ type: 'SOLID', color: { r: 0.88, g: 0.88, b: 0.88 } }];
      track.cornerRadius = 1.5;
      timelineContainer.appendChild(track);

      // Calculate handle positions (relative to timeline width) - exact proportions from UI
      const startPercent = (change.startTime / timelineData.totalDuration) * 100;
      const endPercent = (change.endTime / timelineData.totalDuration) * 100;
      
      // Debug logging to verify proportions
      console.log('[Plugin] Timeline calculation for', change.displayName, ':');
      console.log('[Plugin]   startTime:', change.startTime, 'ms, endTime:', change.endTime, 'ms');
      console.log('[Plugin]   totalDuration:', timelineData.totalDuration, 'ms');
      console.log('[Plugin]   startPercent:', startPercent.toFixed(2), '%, endPercent:', endPercent.toFixed(2), '%');
      console.log('[Plugin]   startPosition:', (startPercent / 100 * TIMELINE_WIDTH).toFixed(2), 'px');
      console.log('[Plugin]   endPosition:', (endPercent / 100 * TIMELINE_WIDTH).toFixed(2), 'px');
      
      // Create timeline bar container (no autolayout - absolute positioning for handles)
      const timelineBarContainer = figma.createFrame();
      timelineBarContainer.name = 'Timeline Bar';
      timelineBarContainer.resize(TIMELINE_WIDTH, 30);
      timelineBarContainer.x = 0;
      timelineBarContainer.y = 4; // Position below track
      timelineBarContainer.fills = [];
      timelineBarContainer.clipsContent = false;
      timelineContainer.appendChild(timelineBarContainer);
      
      // Animation bar between handles (using node color)
      if (change.endTime > change.startTime) {
        const bar = figma.createRectangle();
        const barWidth = Math.max((endPercent - startPercent) / 100 * TIMELINE_WIDTH, 2);
        bar.resize(barWidth, 28);
        bar.x = (startPercent / 100) * TIMELINE_WIDTH;
        bar.y = 1;
        bar.fills = [{ type: 'SOLID', color: nodeColor, opacity: 0.3 }];
        bar.cornerRadius = 2;
        timelineBarContainer.appendChild(bar);
      }

      // Start handle (using node color with blue tint)
      const startHandle = figma.createEllipse();
      startHandle.resize(14, 14);
      startHandle.x = (startPercent / 100) * TIMELINE_WIDTH - 7;
      startHandle.y = 8;
      // Blend node color with blue
      const startHandleColor = {
        r: Math.min(1, nodeColor.r * 0.7 + 0.2),
        g: Math.min(1, nodeColor.g * 0.7 + 0.6),
        b: Math.min(1, nodeColor.b * 0.7 + 1)
      };
      startHandle.fills = [{ type: 'SOLID', color: startHandleColor }];
      startHandle.strokes = [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 } }];
      startHandle.strokeWeight = 2;
      timelineBarContainer.appendChild(startHandle);

      // End handle (using node color with orange tint)
      const endHandle = figma.createEllipse();
      endHandle.resize(14, 14);
      endHandle.x = (endPercent / 100) * TIMELINE_WIDTH - 7;
      endHandle.y = 8;
      // Blend node color with orange
      const endHandleColor = {
        r: Math.min(1, nodeColor.r * 0.7 + 1),
        g: Math.min(1, nodeColor.g * 0.7 + 0.4),
        b: Math.min(1, nodeColor.b * 0.7 + 0.2)
      };
      endHandle.fills = [{ type: 'SOLID', color: endHandleColor }];
      endHandle.strokes = [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 } }];
      endHandle.strokeWeight = 2;
      timelineBarContainer.appendChild(endHandle);

      // Time labels - positioned absolutely to match start/end positions
      const startTimeLabel = figma.createText();
      startTimeLabel.characters = `${change.startTime}ms`;
      startTimeLabel.fontSize = 9;
      startTimeLabel.fills = [{ type: 'SOLID', color: { r: 0.6, g: 0.6, b: 0.6 } }];
      startTimeLabel.x = (startPercent / 100) * TIMELINE_WIDTH;
      startTimeLabel.y = 38; // Position below bar
      timelineContainer.appendChild(startTimeLabel);

      const endTimeLabel = figma.createText();
      endTimeLabel.characters = `${change.endTime}ms`;
      endTimeLabel.fontSize = 9;
      endTimeLabel.fills = [{ type: 'SOLID', color: { r: 0.6, g: 0.6, b: 0.6 } }];
      endTimeLabel.x = (endPercent / 100) * TIMELINE_WIDTH;
      endTimeLabel.y = 38; // Position below bar
      timelineContainer.appendChild(endTimeLabel);
    }
  }

  // Create vertical grid lines that extend from grid section to bottom of last property
  // Calculate the total height needed: from gridSection to bottom of nodeGroupsContainer
  const gridSectionY = gridSection.y;
  const gridSectionHeight = gridSection.height;
  const nodeGroupsHeight = nodeGroupsContainer.height;
  const totalHeight = gridSectionHeight + nodeGroupsHeight;
  
  // Create a container for vertical grid lines (absolutely positioned)
  const gridLinesContainer = figma.createFrame();
  gridLinesContainer.name = 'Grid Lines';
  gridLinesContainer.fills = [];
  gridLinesContainer.clipsContent = false;
  // Position at the start of grid section, extend to bottom of node groups
  gridLinesContainer.x = 0;
  gridLinesContainer.y = gridSectionY;
  gridLinesContainer.resize(timelineFrame.width, totalHeight);
  gridLinesContainer.visible = true;
  
  // Draw vertical lines for each grid tick
  for (let i = 0; i < gridTickPositions.length; i++) {
    const xPos = gridTickPositions[i];
    const gridLine = figma.createRectangle();
    gridLine.name = `Grid Line ${i}`;
    gridLine.resize(1, totalHeight); // 1px wide, full height
    gridLine.x = xPos;
    gridLine.y = 0; // Relative to gridLinesContainer
    gridLine.fills = [{ type: 'SOLID', color: { r: 0.9, g: 0.9, b: 0.9 }, opacity: 0.5 }]; // Light gray, semi-transparent
    gridLinesContainer.appendChild(gridLine);
  }
  
  // Append grid lines container to timeline frame (will be positioned absolutely)
  timelineFrame.appendChild(gridLinesContainer);
  // Ensure grid lines are behind other content (append early, but we'll move it)
  // Actually, we need to ensure proper z-ordering - lines should be behind content
  // In Figma, later appended items appear on top, so we'll append this after everything
  
  // Position the frame
  timelineFrame.x = 0;
  timelineFrame.y = 0;
  
  figma.currentPage.appendChild(timelineFrame);
  figma.viewport.scrollAndZoomIntoView([timelineFrame]);
  
  console.log('[Plugin] Timeline exported successfully to Figma');
  console.log('[Plugin] Grid lines created:', gridTickPositions.length, 'lines at positions:', gridTickPositions);
}

// Format value for display
function formatValue(value: number): string {
  if (Math.abs(value) < 0.01) return '0';
  if (Math.abs(value) < 1) return value.toFixed(2);
  return Math.round(value).toString();
}

