# Figma Animation Handoff Plugin

A Figma plugin that analyzes Smart-Animate transitions between two frames, visualizes property changes in an editable timeline, and exports the timeline as editable Figma layers.

## Features

- **Frame Analysis**: Select two frames with Smart-Animate transitions and automatically detect property changes
- **Property Detection**: Identifies changes in:
  - Position (X, Y)
  - Size (Width, Height)
  - Opacity
  - Rotation
  - Stroke properties (presence, weight)
  - Effects count
- **Timeline Visualization**: 
  - Vertical list of changed properties grouped by parent frame
  - Horizontal draggable timeline bars for each property
  - Adjustable start and end times with visual feedback
- **Export to Figma**: Export the timeline as editable Figma layers with visual timeline representation

## Installation

1. Install dependencies:
```bash
npm install
```

2. Build the plugin:
```bash
npm run build
```
This will build the plugin and automatically copy `manifest.json` to the `dist` folder.

3. Open Figma Desktop app
5. Go to Plugins → Development → Import plugin from manifest
6. Select the `manifest.json` file from the `dist` folder

## Development

### Build for development (with watch mode):
```bash
npm run dev
```

### Build for production:
```bash
npm run build
```

## Usage

1. Open Figma and create or open a design file
2. Create two frames with Smart-Animate transitions between them
3. Select both frames (exactly 2)
4. Run the plugin from Plugins → Development → Animation Handoff
5. Click "Analyze Frames" to detect property changes
6. Adjust the timeline by dragging the start (blue) and end (orange) handles
7. Click "Export to Figma" to create editable timeline layers in your file

## Project Structure

```
Code/
├── src/
│   ├── code.ts      # Main plugin logic (runs in Figma context)
│   ├── ui.ts        # UI logic (runs in plugin iframe)
│   ├── ui.html      # Plugin UI HTML
│   └── types.ts     # TypeScript type definitions
├── dist/            # Built plugin files (generated)
├── manifest.json    # Plugin manifest
├── package.json     # Dependencies and scripts
├── tsconfig.json    # TypeScript configuration
└── webpack.config.js # Webpack build configuration
```

## Technical Details

- Built with TypeScript
- Uses Figma Plugin API v1.0.0
- Webpack for bundling
- HTML/CSS/JavaScript for UI

## Limitations

- Animation duration is currently defaulted to 300ms (Figma API doesn't directly expose prototype transition duration)
- Some advanced property comparisons may not be supported
- Timeline export creates visual representation but doesn't recreate the actual animation

## License

MIT

