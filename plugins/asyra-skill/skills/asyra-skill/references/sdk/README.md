<!-- Generated from sdk/README.md; edit the source and regenerate. External links may describe a newer revision. -->

# Asyra SDKs

Choose an SDK based on what your application needs to do.

| I want to… | Start here |
| --- | --- |
| Embed a whiteboard with sticky notes, arrows, editable styles and typed domain nodes | [Whiteboard SDK](whiteboard/README.md). JavaScript or React, local autosave, custom controls and host-owned persistence/collaboration handoffs. |
| Embed a vector editor with drawing tools, layers, a property inspector and Undo/Redo | [Design SDK](design/README.md). Mount the ready-made React component or use JavaScript to attach the editor to a container. Design includes Canvas as a dependency. |
| Play a simulation and display a sample at each time step | [Simulation SDK](simulation/README.md). Attach playback tools to a Canvas binding. Your application supplies the model and renders each sample. |
| Build my own tools on a canvas my application already owns | [Canvas SDK](canvas/README.md). Bind the existing HTML canvas with `createCanvas`, mount a tool session and release it when the view closes. Binding preserves existing pixels and registers no drawing tools. |

## Start with Design

Follow the [React quickstart](design/README.md#draw-your-first-board-in-react)
or the [JavaScript example](design/README.md#javascript) to draw your first board.
To adapt it to your product, use the [feature catalog](design/FEATURES.md) to
choose which editing tools are available and the [UI guide](design/UI.md) to
place controls in your own layout. For an unpublished build, the
[Design release notes](design/RELEASE_NOTES.md#integration-requirements)
explain how to install the local package archives.

## Using a coding agent

<a href="https://github.com/karote00/asyra/blob/main/plugins/asyra-skill/README.md#install-and-update-with-a-skill-installer" target="_blank" rel="noopener noreferrer">Install Asyra Skill</a>, then describe what your product should do. For example,
ask it to add a drawing board that saves automatically. The same Skill guides
SDK selection, integration and verification. Use the Framework directly when
your product needs behavior beyond the available SDK extension points.
