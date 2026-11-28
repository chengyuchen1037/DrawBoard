// Entry of the production-bundle smoke test for the "extras" blocks (see extras-bundle.test.jsx):
// the real provider plus every extras block, compiled together so they share one BoardContext.
export { BoardProvider } from '../../../src/client/board/provider.jsx'
export { ProgressBlock, StatsBlock, StepsBlock } from '../../../src/client/board/blocks/metrics.jsx'
export { PlayerBlock } from '../../../src/client/board/blocks/player.jsx'
export { ChartBlock } from '../../../src/client/board/blocks/chart.jsx'
export { DiagramBlock } from '../../../src/client/board/blocks/diagram.jsx'
export {
  ActionsBlock,
  ChoiceBlock,
  InputBlock,
  SliderBlock,
  ToggleBlock,
} from '../../../src/client/board/blocks/controls.jsx'
