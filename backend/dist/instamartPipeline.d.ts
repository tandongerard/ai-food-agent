export declare function runInstamartPipeline(message: string, deps: {
    mcpClient: any;
    db: any;
    emitLog: (level: any, source: string, message: string) => void;
    emitStateChange: (state: any) => void;
    emitDomainEvent: (type: string, data?: any) => void;
    getRealAddress: (...args: any[]) => any;
    cancellableSleep: (ms: number, signal: AbortSignal) => Promise<void>;
    scheduledOrderAbort: AbortController | null;
}): Promise<void>;
export declare function executeInstamartOrderAfterAP2(deps: {
    mcpClient: any;
    db: any;
    emitLog: (level: any, source: string, message: string) => void;
    emitStateChange: (state: any) => void;
    emitDomainEvent: (type: string, data?: any) => void;
    getRealAddress: (...args: any[]) => any;
    cancellableSleep: (ms: number, signal: AbortSignal) => Promise<void>;
    scheduledOrderAbort: AbortController | null;
    enableRealOrder: boolean;
}, imData: any): Promise<void>;
//# sourceMappingURL=instamartPipeline.d.ts.map