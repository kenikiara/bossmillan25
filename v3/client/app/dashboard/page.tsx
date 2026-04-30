import Header from '@/components/Header';
import InstrumentSidebar from '@/components/InstrumentSidebar';
import CenterPanel from '@/components/CenterPanel';
import BotControls from '@/components/BotControls';
import LowHangingFruit from '@/components/LowHangingFruit';
import AIAssistant from '@/components/AIAssistant';

export default function DashboardPage() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}>
      <Header />
      <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
        <InstrumentSidebar />
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
          <BotControls />
          <CenterPanel />
        </div>
        <LowHangingFruit />
        <AIAssistant />
      </div>
    </div>
  );
}
