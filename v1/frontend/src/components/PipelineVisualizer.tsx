import React from 'react';
import { MapPin, Search, UtensilsCrossed, ShoppingCart, Ticket, CreditCard, Navigation, CheckCircle2, Loader2, AlertCircle } from 'lucide-react';

interface ToolCall {
  tool: string;
  status: 'pending' | 'calling' | 'success' | 'error';
  durationMs?: number;
}

interface PipelineVisualizerProps {
  currentState: string;
  toolCalls: ToolCall[];
}

const PIPELINE_STEPS = [
  { id: 'get_addresses', label: 'Address', icon: MapPin, state: 'resolving_address' },
  { id: 'search_restaurants', label: 'Search', icon: Search, state: 'searching_restaurants' },
  { id: 'get_restaurant_menu', label: 'Menu', icon: UtensilsCrossed, state: 'fetching_menu' },
  { id: 'update_food_cart', label: 'Cart', icon: ShoppingCart, state: 'building_cart' },
  { id: 'apply_food_coupon', label: 'Coupon', icon: Ticket, state: 'applying_coupons' },
  { id: 'place_food_order', label: 'Order', icon: CreditCard, state: 'placing_order' },
  { id: 'track_food_order', label: 'Track', icon: Navigation, state: 'tracking' },
];

const STATE_ORDER = [
  'idle', 'analyzing', 'resolving_address', 'searching_restaurants',
  'fetching_menu', 'building_cart', 'applying_coupons', 'requesting_ap2',
  'placing_order', 'tracking', 'completed'
];

const PipelineVisualizer: React.FC<PipelineVisualizerProps> = ({ currentState, toolCalls }) => {
  const currentStateIndex = STATE_ORDER.indexOf(currentState);

  const getNodeStatus = (step: typeof PIPELINE_STEPS[0]) => {
    // Check tool calls first
    const toolCall = toolCalls.find(tc => tc.tool === step.id);
    if (toolCall) {
      if (toolCall.status === 'calling') return 'active';
      if (toolCall.status === 'success') return 'completed';
      if (toolCall.status === 'error') return 'error';
    }

    const stepStateIndex = STATE_ORDER.indexOf(step.state);
    if (stepStateIndex < 0) return 'pending';
    if (currentStateIndex > stepStateIndex) return 'completed';
    if (currentState === step.state) return 'active';
    return 'pending';
  };

  const getConnectorStatus = (index: number) => {
    if (index >= PIPELINE_STEPS.length - 1) return 'pending';
    const currentNode = getNodeStatus(PIPELINE_STEPS[index]);
    const nextNode = getNodeStatus(PIPELINE_STEPS[index + 1]);
    if (currentNode === 'completed' && (nextNode === 'completed' || nextNode === 'active')) return 'completed';
    if (currentNode === 'completed' && nextNode === 'pending') return 'active';
    return 'pending';
  };

  return (
    <div className="glass-panel p-4">
      <div className="flex items-center gap-2 mb-4">
        <div className="w-2 h-2 rounded-full bg-swiggy animate-pulse" />
        <span className="text-[10px] font-mono font-bold text-ink-tertiary tracking-[0.15em] uppercase">
          MCP Pipeline
        </span>
      </div>

      {/* Pipeline */}
      <div className="flex items-center justify-between overflow-x-auto pb-2 gap-1">
        {PIPELINE_STEPS.map((step, index) => {
          const status = getNodeStatus(step);
          const connectorStatus = getConnectorStatus(index);
          const Icon = step.icon;
          const toolCall = toolCalls.find(tc => tc.tool === step.id);

          return (
            <React.Fragment key={step.id}>
              <div className="flex flex-col items-center gap-1.5 flex-shrink-0">
                {/* Node */}
                <div className={`pipeline-node ${status}`} title={step.id}>
                  {status === 'active' && <Loader2 className="w-3 h-3 animate-spin" />}
                  {status === 'completed' && <CheckCircle2 className="w-3 h-3" />}
                  {status === 'error' && <AlertCircle className="w-3 h-3" />}
                  {status === 'pending' && <Icon className="w-3 h-3" />}
                  <span>{step.label}</span>
                </div>

                {/* Duration badge */}
                {toolCall?.durationMs && status === 'completed' && (
                  <span className="text-[9px] font-mono text-emerald/60">
                    {toolCall.durationMs}ms
                  </span>
                )}
              </div>

              {/* Connector */}
              {index < PIPELINE_STEPS.length - 1 && (
                <div className={`pipeline-connector ${connectorStatus}`} />
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};

export default PipelineVisualizer;
