/// <reference lib="dom" />
import { PropertyChange, TimelineData } from './types';

// Log immediately when script loads - with error handling
try {
  console.log('[UI] ========== EXTERNAL SCRIPT LOADING ==========');
  console.log('[UI] window.location:', window.location.href);
  console.log('[UI] document.readyState:', document.readyState);
  console.log('[UI] Script timestamp:', new Date().toISOString());
} catch (e) {
  console.error('[UI] Error in initial logging:', e);
}

// Declare parent for Figma plugin UI context
interface Message {
  type: string;
  message?: string;
  data?: TimelineData;
}

let timelineData: TimelineData | null = null;
let draggedHandle: { propertyKey: string; handleType: 'start' | 'end' } | null = null;
let isDragging = false;

// Generate unique key for a property change
function getPropertyKey(change: PropertyChange): string {
  return `${change.layerPath}_${change.property}`;
}

// UI element references
let analyzeBtn: HTMLButtonElement | null = null;
let exportBtn: HTMLButtonElement | null = null;
let messageDiv: HTMLDivElement | null = null;
let timelineContainer: HTMLDivElement | null = null;

// Handle messages from plugin code - MUST be set up immediately
console.log('[UI] Setting up window.onmessage handler...');
console.log('[UI] Current window.onmessage:', window.onmessage);

window.onmessage = (event: MessageEvent) => {
  console.log('[UI] ========== RECEIVED WINDOW MESSAGE ==========');
  console.log('[UI] Event:', event);
  console.log('[UI] Event.data:', event.data);
  
  // Check if this is a message from the plugin
  if (!event.data || typeof event.data !== 'object') {
    console.log('[UI] Not a valid message, ignoring');
    return;
  }

  const pluginMessage = event.data.pluginMessage;
  if (!pluginMessage) {
    console.log('[UI] No pluginMessage in event data, ignoring');
    return;
  }

  console.log('[UI] Plugin message received:', pluginMessage);

  const msg = pluginMessage as Message;

  if (msg.type === 'error') {
    console.log('[UI] Error message:', msg.message);
    showMessage(msg.message || 'An error occurred', 'error');
    if (analyzeBtn) {
      analyzeBtn.disabled = false;
      analyzeBtn.textContent = 'Analyze Frames';
    }
    if (timelineContainer) {
      timelineContainer.classList.remove('active');
    }
    if (exportBtn) {
      exportBtn.style.display = 'none';
    }
  } else if (msg.type === 'timeline-data') {
    console.log('[UI] Timeline data received:', msg.data);
    timelineData = msg.data || null;
    console.log('[UI] timelineData set to:', timelineData);
    if (timelineData) {
      console.log('[UI] Calling renderTimeline with data:', timelineData);
      renderTimeline(timelineData);
      console.log('[UI] renderTimeline completed');

      if (analyzeBtn) {
        analyzeBtn.disabled = false;
        analyzeBtn.textContent = 'Analyze Frames';
        console.log('[UI] Analyze button reset');
      }
      if (exportBtn) {
        exportBtn.style.display = 'block';
        console.log('[UI] Export button shown');
      }
      if (timelineContainer) {
        timelineContainer.classList.add('active');
        console.log('[UI] Timeline container activated');
      }
      showMessage('Analysis complete! Adjust the timeline as needed.', 'success');
      console.log('[UI] Success message shown');
    } else {
      console.error('[UI] No timeline data provided');
    }
  } else if (msg.type === 'export-complete') {
    console.log('[UI] Export complete');
    showMessage('Timeline exported to Figma successfully!', 'success');
  } else if (msg.type === 'test-connection-response') {
    console.log('[UI] Test connection response received');
    showMessage('Connection test successful!', 'success');
  } else {
    console.log('[UI] Unknown message type:', msg.type);
  }
};

// Initialize when DOM is ready
const initUI = () => {
  console.log('[UI] Initializing UI logic...');
  
  try {
    // Get UI elements
    analyzeBtn = document.getElementById('analyzeBtn') as HTMLButtonElement;
    exportBtn = document.getElementById('exportBtn') as HTMLButtonElement;
    messageDiv = document.getElementById('message') as HTMLDivElement;
    timelineContainer = document.getElementById('timelineContainer') as HTMLDivElement;

    console.log('[UI] Elements found:', { 
      analyzeBtn: !!analyzeBtn, 
      exportBtn: !!exportBtn, 
      messageDiv: !!messageDiv, 
      timelineContainer: !!timelineContainer 
    });

    // Verify all elements exist
    if (!analyzeBtn) throw new Error('analyzeBtn element not found!');
    if (!exportBtn) throw new Error('exportBtn element not found!');
    if (!messageDiv) throw new Error('messageDiv element not found!');
    if (!timelineContainer) throw new Error('timelineContainer element not found!');

    console.log('[UI] All elements validated');

    // Mark button as handled by external script
    analyzeBtn.setAttribute('data-handled', 'true');

    // Analyze button
    analyzeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      
      console.log('[UI] Analyze button clicked (External Handler)');
      
      if (!analyzeBtn || !messageDiv) {
        console.error('[UI] Elements not available');
        return;
      }

      analyzeBtn.disabled = true;
      analyzeBtn.textContent = 'Analyzing...';
      messageDiv.innerHTML = '';
      messageDiv.style.display = 'none';
      
      console.log('[UI] Sending analyze-frames message');
      try {
        parent.postMessage({ pluginMessage: { type: 'analyze-frames' } }, '*');
        console.log('[UI] Analyze message sent to parent');
      } catch (error) {
        console.error('[UI] Error sending analyze message:', error);
        showMessage('Error: Failed to send message. Check console.', 'error');
        analyzeBtn.disabled = false;
        analyzeBtn.textContent = 'Analyze Frames';
      }
    });

    // Export button
    exportBtn.addEventListener('click', (e) => {
      e.preventDefault();
      console.log('[UI] Export button clicked (External Handler)');
      if (!timelineData) {
        showMessage('No timeline data to export', 'error');
        return;
      }
      
      try {
        parent.postMessage(
          { pluginMessage: { type: 'export-to-figma', data: timelineData } },
          '*'
        );
        console.log('[UI] Export message sent');
      } catch (error) {
        console.error('[UI] Error sending export message:', error);
        showMessage('Error: Failed to send export message', 'error');
      }
    });

    console.log('[UI] Event listeners attached successfully');

    // Send test connection message
    console.log('[UI] Sending test connection message...');
    try {
      parent.postMessage({ pluginMessage: { type: 'test-connection' } }, '*');
      console.log('[UI] Test connection message sent');
    } catch (error) {
      console.error('[UI] Error sending test connection:', error);
    }

  } catch (error) {
    console.error('[UI] Initialization error:', error);
    const errorMsg = error instanceof Error ? error.message : 'Unknown error';
    
    // Show error in UI
    const body = document.body;
    if (body) {
      const errorDiv = document.createElement('div');
      errorDiv.style.cssText = 'padding: 20px; color: #c00; background: #fee; border-radius: 4px; margin: 20px;';
      errorDiv.innerHTML = `
        <h2 style="margin: 0 0 10px 0;">Plugin Error</h2>
        <p style="margin: 0;">Failed to initialize: ${errorMsg}</p>
        <p style="margin: 10px 0 0 0; font-size: 11px;">Check console for details.</p>
      `;
      body.prepend(errorDiv);
    }
  }
};

// Attach initialization logic
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initUI);
} else {
  initUI();
}

function showMessage(message: string, type: 'error' | 'success') {
  if (!messageDiv) {
    console.error('[UI] messageDiv not available');
    return;
  }

  messageDiv.className = type;
  messageDiv.textContent = message;
  messageDiv.style.display = 'block';
  
  if (type === 'success') {
    setTimeout(() => {
      if (messageDiv) {
        messageDiv.style.display = 'none';
      }
    }, 3000);
  }
}

function renderTimeline(data: TimelineData) {
  console.log('[UI] renderTimeline called with data:', data);
  if (!timelineContainer) {
    console.error('[UI] timelineContainer not available');
    return;
  }

  console.log('[UI] Clearing timelineContainer');
  timelineContainer.innerHTML = '';

  if (!data || !data.propertyChanges || data.propertyChanges.length === 0) {
    console.log('[UI] No property changes found, showing message');
    timelineContainer.innerHTML = '<div class="loading">No property changes found</div>';
    return;
  }

  console.log('[UI] Found', data.propertyChanges.length, 'property changes');

  // Group changes by node/layer (using layerPath for unique identification)
  const changesByNode = new Map<string, PropertyChange[]>();
  for (const change of data.propertyChanges) {
    // Use layerPath as the unique key for grouping by node
    const key = change.layerPath;
    if (!changesByNode.has(key)) {
      changesByNode.set(key, []);
    }
    changesByNode.get(key)!.push(change);
  }

  let propertyIndex = 0;
  // Sort nodes by their layer name for consistent display
  const sortedNodes = Array.from(changesByNode.entries()).sort((a, b) => {
    return a[1][0].layerName.localeCompare(b[1][0].layerName);
  });

  for (const [nodePath, changes] of sortedNodes) {
    const nodeGroup = document.createElement('div');
    nodeGroup.className = 'node-group';
    nodeGroup.setAttribute('data-node-path', nodePath);
    
    const nodeHeader = document.createElement('div');
    nodeHeader.className = 'node-header';
    
    const nodeNameSpan = document.createElement('span');
    nodeNameSpan.textContent = changes[0].layerName; // Use layer name for display
    nodeHeader.appendChild(nodeNameSpan);
    
    // Add remove button for entire node
    const removeNodeBtn = document.createElement('button');
    removeNodeBtn.className = 'remove-btn';
    removeNodeBtn.textContent = 'Remove Node';
    removeNodeBtn.title = 'Remove all properties for this node';
    removeNodeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      removeNode(nodePath);
    });
    nodeHeader.appendChild(removeNodeBtn);
    
    nodeGroup.appendChild(nodeHeader);

    // Sort properties within each node by display name
    const sortedChanges = [...changes].sort((a, b) => {
      return a.displayName.localeCompare(b.displayName);
    });

    for (const change of sortedChanges) {
      const row = createPropertyRow(change, data.totalDuration, propertyIndex);
      nodeGroup.appendChild(row);
      propertyIndex++; // Keep for backwards compatibility but use unique key for drag
    }

    timelineContainer.appendChild(nodeGroup);
  }
}

function createPropertyRow(
  change: PropertyChange,
  totalDuration: number,
  propertyIndex: number
): HTMLDivElement {
  const row = document.createElement('div');
  row.className = 'property-row';

  const info = document.createElement('div');
  info.className = 'property-info';
  
  const name = document.createElement('div');
  name.className = 'property-name';
  name.textContent = change.displayName;
  info.appendChild(name);

  const layer = document.createElement('div');
  layer.className = 'property-layer';
  layer.textContent = change.layerName;
  info.appendChild(layer);

  const values = document.createElement('div');
  values.className = 'property-values';
  // Check if this is a fill color change with hex values
  if (change.property === 'fillColor' && change.startValueHex && change.endValueHex) {
    values.textContent = `${change.startValueHex} → ${change.endValueHex}`;
  } else {
    values.textContent = `${formatValue(change.startValue)} → ${formatValue(change.endValue)}`;
  }
  info.appendChild(values);

  // Add remove button for this property (before info so it appears on the left)
  const removePropertyBtn = document.createElement('button');
  removePropertyBtn.className = 'remove-btn property-remove-btn';
  removePropertyBtn.textContent = '×';
  removePropertyBtn.title = 'Remove this property from timeline';
  removePropertyBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    removeProperty(getPropertyKey(change));
  });
  row.appendChild(removePropertyBtn);
  
  row.appendChild(info);

  const timelineWrapper = document.createElement('div');
  timelineWrapper.className = 'timeline-wrapper';

  const timelineTrack = document.createElement('div');
  timelineTrack.className = 'timeline-track';
  timelineWrapper.appendChild(timelineTrack);

  const grid = createTimelineGrid(totalDuration, 400);
  timelineWrapper.appendChild(grid);

  const startPercent = (change.startTime / totalDuration) * 100;
  const endPercent = (change.endTime / totalDuration) * 100;
  const barWidth = endPercent - startPercent;

  if (barWidth > 0) {
    const bar = document.createElement('div');
    bar.className = 'timeline-bar';
    bar.style.left = `${startPercent}%`;
    bar.style.width = `${barWidth}%`;
    timelineWrapper.appendChild(bar);
  }

  const propertyKey = getPropertyKey(change);
  
  const startHandle = document.createElement('div');
  startHandle.className = 'timeline-handle start';
  startHandle.style.left = `${startPercent}%`;
  startHandle.addEventListener('mousedown', (e) => handleMouseDown(e, propertyKey, 'start'));
  
  const startTimeDisplay = document.createElement('div');
  startTimeDisplay.className = 'time-display';
  startTimeDisplay.textContent = `${change.startTime}ms`;
  startTimeDisplay.style.left = `${startPercent}%`;
  timelineWrapper.appendChild(startTimeDisplay);
  timelineWrapper.appendChild(startHandle);

  const endHandle = document.createElement('div');
  endHandle.className = 'timeline-handle end';
  endHandle.style.left = `${endPercent}%`;
  endHandle.addEventListener('mousedown', (e) => handleMouseDown(e, propertyKey, 'end'));
  
  const endTimeDisplay = document.createElement('div');
  endTimeDisplay.className = 'time-display';
  endTimeDisplay.textContent = `${change.endTime}ms`;
  endTimeDisplay.style.left = `${endPercent}%`;
  timelineWrapper.appendChild(endTimeDisplay);
  timelineWrapper.appendChild(endHandle);

  row.appendChild(timelineWrapper);
  return row;
}

function createTimelineGrid(totalDuration: number, width: number): HTMLDivElement {
  const grid = document.createElement('div');
  grid.className = 'timeline-grid';

  const numTicks = 5;
  const tickInterval = totalDuration / numTicks;

  for (let i = 0; i <= numTicks; i++) {
    const time = i * tickInterval;
    const percent = (time / totalDuration) * 100;

    const line = document.createElement('div');
    line.className = 'grid-line';
    line.style.left = `${percent}%`;

    const label = document.createElement('div');
    label.className = 'grid-label';
    label.textContent = `${Math.round(time)}ms`;
    label.style.left = `${percent}%`;

    grid.appendChild(line);
    grid.appendChild(label);
  }

  return grid;
}

function handleMouseDown(
  e: MouseEvent,
  propertyKey: string,
  handleType: 'start' | 'end'
) {
  e.preventDefault();
  e.stopPropagation();
  isDragging = true;
  draggedHandle = { propertyKey, handleType };

  const handle = e.target as HTMLElement;
  const timelineWrapper = handle.closest('.timeline-wrapper') as HTMLElement;
  if (!timelineWrapper || !timelineData) return;

  handle.style.cursor = 'grabbing';
  handle.style.opacity = '0.8';
  document.body.style.userSelect = 'none';

  // Store initial rect to avoid recalculating layout during drag (which causes jumping)
  const wrapperRect = timelineWrapper.getBoundingClientRect();
  
  // Find related elements to update visually without full re-render
  const timelineBar = timelineWrapper.querySelector('.timeline-bar') as HTMLElement;
  const timeDisplay = handle.previousElementSibling?.classList.contains('time-display') 
    ? handle.previousElementSibling as HTMLElement 
    : handle.nextElementSibling as HTMLElement; // Logic depends on start vs end handle

  const updateHandle = (clientX: number) => {
    if (!timelineData || !draggedHandle) return;

    // Use stored rect for consistent calculation
    const x = clientX - wrapperRect.left;
    const percent = Math.max(0, Math.min(100, (x / wrapperRect.width) * 100));
    const time = Math.round(Math.max(0, Math.min(timelineData.totalDuration, (percent / 100) * timelineData.totalDuration)));

    // Find the change by unique key instead of index
    const change = timelineData.propertyChanges.find(c => getPropertyKey(c) === draggedHandle!.propertyKey);
    if (!change) return;

    // Update data model
    if (draggedHandle.handleType === 'start') {
      // Constrain to end time
      const newTime = Math.min(time, change.endTime - 10);
      change.startTime = newTime;
      
      // Update visual position directly
      const newPercent = (newTime / timelineData.totalDuration) * 100;
      handle.style.left = `${newPercent}%`;
      
      // Update bar start position and width
      if (timelineBar) {
        const endPercent = (change.endTime / timelineData.totalDuration) * 100;
        timelineBar.style.left = `${newPercent}%`;
        timelineBar.style.width = `${endPercent - newPercent}%`;
      }
      
      // Update time display text and position
      // Note: In the render function, time-display is appended before start handle
      // but DOM structure might vary. Let's find the correct display element.
      // Based on m() function: time-display, handle (start) OR time-display, handle (end)
      const display = timelineWrapper.querySelectorAll('.time-display')[0] as HTMLElement;
      if (display) {
        display.textContent = `${newTime}ms`;
        display.style.left = `${newPercent}%`;
      }
      
    } else {
      // Constrain to start time
      const newTime = Math.max(time, change.startTime + 10);
      change.endTime = newTime;
      
      // Update visual position directly
      const newPercent = (newTime / timelineData.totalDuration) * 100;
      handle.style.left = `${newPercent}%`;
      
      // Update bar width
      if (timelineBar) {
        const startPercent = (change.startTime / timelineData.totalDuration) * 100;
        timelineBar.style.width = `${newPercent - startPercent}%`;
      }
      
      // Update time display text and position
      const displays = timelineWrapper.querySelectorAll('.time-display');
      const display = displays[displays.length > 1 ? 1 : 0] as HTMLElement; // End time is usually the second one
      if (display) {
        display.textContent = `${newTime}ms`;
        display.style.left = `${newPercent}%`;
      }
    }
  };

  const handleMouseMove = (e: MouseEvent) => {
    if (isDragging) {
      updateHandle(e.clientX);
    }
  };

  const handleMouseUp = () => {
    isDragging = false;
    draggedHandle = null;
    document.body.style.userSelect = '';
    document.removeEventListener('mousemove', handleMouseMove);
    document.removeEventListener('mouseup', handleMouseUp);
    
    // Final re-render to ensure everything is consistent
    if (timelineData) {
      renderTimeline(timelineData);
      
      // Send update to plugin
      try {
        parent.postMessage(
          { pluginMessage: { type: 'update-timeline', data: timelineData } },
          '*'
        );
      } catch (error) {
        console.error('[UI] Error updating timeline:', error);
      }
    }
  };

  document.addEventListener('mousemove', handleMouseMove);
  document.addEventListener('mouseup', handleMouseUp);
  // Don't update immediately on mousedown - wait for mousemove to avoid jumping
}

function formatValue(value: number): string {
  if (Math.abs(value) < 0.01) return '0';
  if (Math.abs(value) < 1) return value.toFixed(2);
  return Math.round(value).toString();
}

// Remove a property from the timeline
function removeProperty(propertyKey: string) {
  console.log('[UI] Removing property:', propertyKey);
  
  if (!timelineData || !timelineData.propertyChanges) {
    console.error('[UI] No timeline data available');
    return;
  }
  
  // Filter out the property to remove
  timelineData.propertyChanges = timelineData.propertyChanges.filter(change => {
    return getPropertyKey(change) !== propertyKey;
  });
  
  console.log('[UI] Removed property, remaining:', timelineData.propertyChanges.length);
  
  // Re-render timeline
  renderTimeline(timelineData);
  
  // Sync back to plugin
  syncTimelineData();
}

// Remove all properties for a node from the timeline
function removeNode(nodePath: string) {
  console.log('[UI] Removing node:', nodePath);
  
  if (!timelineData || !timelineData.propertyChanges) {
    console.error('[UI] No timeline data available');
    return;
  }
  
  // Filter out all properties for this node
  timelineData.propertyChanges = timelineData.propertyChanges.filter(change => {
    return change.layerPath !== nodePath;
  });
  
  console.log('[UI] Removed node, remaining:', timelineData.propertyChanges.length);
  
  // Re-render timeline
  renderTimeline(timelineData);
  
  // Sync back to plugin
  syncTimelineData();
}

// Sync timeline data back to plugin
function syncTimelineData() {
  if (!timelineData) {
    console.error('[UI] No timeline data to sync');
    return;
  }
  
  console.log('[UI] Syncing timeline data to plugin');
  try {
    parent.postMessage({
      pluginMessage: {
        type: 'update-timeline',
        data: timelineData,
      },
    }, '*');
    console.log('[UI] Timeline data synced successfully');
  } catch (error) {
    console.error('[UI] Error syncing timeline data:', error);
  }
}

console.log('[UI] Script execution complete');
