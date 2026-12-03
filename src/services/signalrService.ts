class SignalRService {
  public async startConnection(_hubUrl: string = '/hubs/pos'): Promise<void> {
    return Promise.resolve();
  }

  public on(_eventName: string, _callback: (...args: any[]) => void): void {
    // Demo mode: SignalR disabled
  }

  public off(_eventName: string): void {
    // Demo mode: SignalR disabled
  }

  public async stopConnection(): Promise<void> {
    return Promise.resolve();
  }
}

export const signalRService = new SignalRService();
