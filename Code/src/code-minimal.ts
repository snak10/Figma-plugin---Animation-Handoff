/// <reference types="@figma/plugin-typings" />

console.log('[Plugin] CODE FILE LOADED');

// Show the plugin UI
figma.showUI(__html__, {
  width: 800,
  height: 700,
  themeColors: true,
});

console.log('[Plugin] UI shown');

// Handle messages from UI
figma.ui.onmessage = (msg: any) => {
  console.log('[Plugin] ===== MESSAGE RECEIVED =====');
  console.log('[Plugin] Message:', msg);
  console.log('[Plugin] Type:', msg.type);
  
  if (msg.type === 'test-create-rect') {
    console.log('[Plugin] Creating rectangle...');
    
    try {
      const rect = figma.createRectangle();
      rect.name = 'Test Rectangle';
      rect.resize(100, 100);
      rect.x = 100;
      rect.y = 100;
      rect.fills = [{ type: 'SOLID', color: { r: 0.2, g: 0.6, b: 1 } }];
      
      figma.currentPage.appendChild(rect);
      figma.currentPage.selection = [rect];
      figma.viewport.scrollAndZoomIntoView([rect]);
      
      console.log('[Plugin] Rectangle created!');
      
      figma.ui.postMessage({
        type: 'test-create-rect-response',
        message: 'Rectangle created successfully!',
      });
      
      console.log('[Plugin] Response sent');
    } catch (error) {
      console.error('[Plugin] Error:', error);
      figma.ui.postMessage({
        type: 'error',
        message: 'Error: ' + (error instanceof Error ? error.message : String(error)),
      });
    }
  } else {
    console.log('[Plugin] Unknown message type:', msg.type);
  }
};

console.log('[Plugin] Message handler set up');

