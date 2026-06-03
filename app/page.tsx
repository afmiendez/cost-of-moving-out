'use client';

import dynamic from 'next/dynamic';

// Dynamically loading the map container strictly on the client side
const MovingDashboardNoSSR = dynamic(
  () => import('./MovingDashboard'),
  { 
    ssr: false,
    loading: () => (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#F9FAFB', fontFamily: 'sans-serif', color: '#4B5563' }}>
        <h3>Loading Spatial Vector Framework...</h3>
      </div>
    )
  }
);

export default function Home() {
  return <MovingDashboardNoSSR />;
}