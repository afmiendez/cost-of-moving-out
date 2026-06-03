'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import { MapContainer, TileLayer, GeoJSON } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';

const MARKET_BASELINES = {
  lastUpdated: "June 2026",
  byBedroomsRent: { studio: 900, '1bed': 987, '2bed': 1213, '3bed': 1406 },
  regionalWeights: {
    'Manchester': 1.15,
    'Salford': 0.96,
    'Trafford': 1.18,
    'Stockport': 1.04,
    'Tameside': 0.76,
    'Oldham': 0.72,
    'Rochdale': 0.74,
    'Bury': 0.82,
    'Bolton': 0.78,
    'Wigan': 0.70
  },
  fixedCosts: { councilTaxEstimate: 140, utilitiesEstimate: 150 }
};

const STUDENT_LOAN_PLANS = {
  none: { name: "No Student Loan", threshold: 0, rate: 0.0 },
  plan1: { name: "Plan 1 (Pre-2012 / NI)", threshold: 26900, rate: 0.09 },
  plan2: { name: "Plan 2 (2012 - 2023 England/Wales)", threshold: 29385, rate: 0.09 },
  plan4: { name: "Plan 4 (Scotland)", threshold: 33795, rate: 0.09 },
  plan5: { name: "Plan 5 (Post-2023 England)", threshold: 25000, rate: 0.09 },
  postgrad: { name: "Postgraduate Loan", threshold: 21000, rate: 0.06 }
};

export default function MovingDashboard() {
  const [geojsonData, setGeojsonData] = useState<any>(null);
  const [selectedRegion, setSelectedRegion] = useState<keyof typeof MARKET_BASELINES.regionalWeights>('Manchester');
  const [propertySize, setPropertySize] = useState<keyof typeof MARKET_BASELINES.byBedroomsRent>('1bed');
  const [foodBudget, setFoodBudget] = useState(200);
  const [leisureBudget, setLeisureBudget] = useState(150);
  const [hasCar, setHasCar] = useState(false);
  const [studentLoanPlan, setStudentLoanPlan] = useState<keyof typeof STUDENT_LOAN_PLANS>('none');
  const [isMounted, setIsMounted] = useState(false);

  const [carInsurance, setCarInsurance] = useState(48); 
  const [carFuel, setCarFuel] = useState(106);        
  const [carTaxMaintenance, setCarTaxMaintenance] = useState(56); 

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const geojsonLayerRef = useRef<any>(null);

  useEffect(() => {
    setIsMounted(true);
    
    fetch('/manchester.json')
      .then(res => {
        if (!res.ok) throw new Error("Local GeoJSON file not found in public folder");
        return res.json();
      })
      .then(data => {
        setGeojsonData(data);
      })
      .catch(err => {
        console.error("Failed loading local GeoJSON map data:", err);
      });
  }, []);

  useEffect(() => {
    if (geojsonLayerRef.current) {
      geojsonLayerRef.current.setStyle(geojsonStyle);
    }
  }, [selectedRegion, geojsonData]);

  const monthlyCosts = useMemo(() => {
    const weight = MARKET_BASELINES.regionalWeights[selectedRegion] || 1.0;
    const baseRentPrice = MARKET_BASELINES.byBedroomsRent[propertySize];
    const housingCost = baseRentPrice * weight;

    const councilTax = MARKET_BASELINES.fixedCosts.councilTaxEstimate * weight;
    const utilities = MARKET_BASELINES.fixedCosts.utilitiesEstimate;
    const totalCarCost = hasCar ? (Number(carInsurance) + Number(carFuel) + Number(carTaxMaintenance)) : 0;
    const totalTransitCost = hasCar ? totalCarCost : 40;

    const totalOutgoings = housingCost + councilTax + utilities + Number(foodBudget) + totalTransitCost + Number(leisureBudget);

    return {
      housing: housingCost,
      councilTax: councilTax,
      utilities: utilities,
      food: Number(foodBudget),
      transport: totalTransitCost,
      leisure: Number(leisureBudget),
      total: totalOutgoings
    };
  }, [selectedRegion, propertySize, foodBudget, hasCar, carInsurance, carFuel, carTaxMaintenance, leisureBudget]);

  const calculations = useMemo(() => {
    const targetNetMinimum = monthlyCosts.total * 1.10;
    const targetNetComfortable = monthlyCosts.total + 600;
    const targetNetHigh = (monthlyCosts.total * 2) + 500;

    const reverseTaxEngine = (targetNet: number) => {
      let annualGross = targetNet * 12;
      let iterations = 0;
      let difference = 100;

      while (difference > 1 && iterations < 100) {
        let personalAllowance = 12570;
        if (annualGross > 100000) {
          const reduction = Math.floor((annualGross - 100000) / 2);
          personalAllowance = Math.max(0, personalAllowance - reduction);
        }

        let taxableIncome = Math.max(0, annualGross - personalAllowance);
        let incomeTax = 0;

        if (taxableIncome > 0) {
          if (taxableIncome <= 37700) {
            incomeTax = taxableIncome * 0.20;
          } else if (taxableIncome <= 125140) {
            incomeTax = (37700 * 0.20) + ((taxableIncome - 37700) * 0.40);
          } else {
            incomeTax = (37700 * 0.20) + ((125140 - 37700) * 0.40) + ((taxableIncome - 125140) * 0.45);
          }
        }

        let nationalInsurance = 0;
        if (annualGross > 12570) {
          if (annualGross <= 50270) {
            nationalInsurance = (annualGross - 12570) * 0.08;
          } else {
            nationalInsurance = (50270 - 12570) * 0.08 + (annualGross - 50270) * 0.02;
          }
        }

        let studentLoanDeduction = 0;
        const loanConfig = STUDENT_LOAN_PLANS[studentLoanPlan];
        if (loanConfig.threshold > 0 && annualGross > loanConfig.threshold) {
          studentLoanDeduction = (annualGross - loanConfig.threshold) * loanConfig.rate;
        }

        const calculatedNet = (annualGross - incomeTax - nationalInsurance - studentLoanDeduction) / 12;
        difference = targetNet - calculatedNet;
        annualGross += difference * 15; 
        iterations++;
      }
      return Math.round(annualGross);
    };

    const minGross = reverseTaxEngine(targetNetMinimum);
    const comfortableGross = reverseTaxEngine(targetNetComfortable);
    const highGross = reverseTaxEngine(targetNetHigh);

    const getBreakdown = (gross: number) => {
      let pa = 12570;
      if (gross > 100000) {
        pa = Math.max(0, pa - Math.floor((gross - 100000) / 2));
      }
      let taxable = Math.max(0, gross - pa);
      let tax = 0;
      if (taxable > 0) {
        if (taxable <= 37700) tax = taxable * 0.20;
        else if (taxable <= 125140) tax = (37700 * 0.20) + ((taxable - 37700) * 0.40);
        else tax = (37700 * 0.20) + ((125140 - 37700) * 0.40) + ((taxable - 125140) * 0.45);
      }
      let ni = 0;
      if (gross > 12570) {
        if (gross <= 50270) ni = (gross - 12570) * 0.08;
        else ni = (50270 - 12570) * 0.08 + (gross - 50270) * 0.02;
      }
      let sl = 0;
      const loanConfig = STUDENT_LOAN_PLANS[studentLoanPlan];
      if (loanConfig.threshold > 0 && gross > loanConfig.threshold) {
        sl = (gross - loanConfig.threshold) * loanConfig.rate;
      }
      return {
        gross: gross,
        netMonthly: Math.round((gross - tax - ni - sl) / 12),
        studentLoanMonthly: Math.round(sl / 12)
      };
    };

    return {
      minimum: getBreakdown(minGross),
      comfortable: getBreakdown(comfortableGross),
      high: getBreakdown(highGross)
    };
  }, [monthlyCosts, studentLoanPlan]);

  useEffect(() => {
    if (!isMounted) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const chartSlices = [
      { label: 'Rent', value: monthlyCosts.housing, color: '#3B82F6' },
      { label: 'Council Tax', value: monthlyCosts.councilTax, color: '#10B981' },
      { label: 'Bills & Utilities', value: monthlyCosts.utilities, color: '#EF4444' },
      { label: 'Groceries', value: monthlyCosts.food, color: '#F59E0B' },
      { label: 'Travel & Transport', value: monthlyCosts.transport, color: '#8B5CF6' },
      { label: 'Fun & Leisure', value: monthlyCosts.leisure, color: '#EC4899' }
    ];

    const totalValue = chartSlices.reduce((sum, item) => sum + item.value, 0);
    let startAngle = 0;
    const centerX = 110;
    const centerY = 110;
    const radius = 80;

    chartSlices.forEach(item => {
      if (item.value <= 0) return;
      const sliceAngle = (item.value / totalValue) * 2 * Math.PI;
      ctx.beginPath();
      ctx.moveTo(centerX, centerY);
      ctx.arc(centerX, centerY, radius, startAngle, startAngle + sliceAngle);
      ctx.closePath();
      ctx.fillStyle = item.color;
      ctx.fill();
      startAngle += sliceAngle;
    });

    ctx.beginPath();
    ctx.arc(centerX, centerY, 50, 0, 2 * Math.PI);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();

    chartSlices.forEach((item, index) => {
      const rectX = 220;
      const rectY = 15 + index * 30;
      ctx.fillStyle = item.color;
      ctx.fillRect(rectX, rectY, 14, 14);
      ctx.fillStyle = '#1F2937';
      ctx.font = '13px sans-serif';
      ctx.fillText(`${item.label}: £${Math.round(item.value)}`, rectX + 22, rectY + 12);
    });
  }, [monthlyCosts, isMounted]);

  const cleanBoroughName = (feature: any) => {
    let name = feature.properties.LAD25NM || feature.properties.name || "";
    if (name.includes("Manchester")) return "Manchester";
    if (name.includes("Salford")) return "Salford";
    if (name.includes("Trafford")) return "Trafford";
    if (name.includes("Stockport")) return "Stockport";
    return name;
  };

  const onEachBorough = (feature: any, layer: any) => {
    const boroughName = cleanBoroughName(feature);

    layer.on({
      click: () => {
        setSelectedRegion(boroughName);
      },
      mouseover: (e: any) => {
        const container = e.target;
        if (cleanBoroughName(container.feature) !== selectedRegion) {
          container.setStyle({ fillOpacity: 0.6, weight: 3, color: '#3B82F6' });
        }
      },
      mouseout: (e: any) => {
        const container = e.target;
        if (cleanBoroughName(container.feature) !== selectedRegion) {
          container.setStyle({ fillOpacity: 0.15, weight: 2, color: '#9CA3AF' });
        }
      }
    });
  };

  const geojsonStyle = (feature: any) => {
    const boroughName = cleanBoroughName(feature);
    const isSelected = boroughName === selectedRegion;
    return {
      fillColor: isSelected ? '#3B82F6' : '#4B5563',
      weight: isSelected ? 3 : 2,
      opacity: 1,
      color: isSelected ? '#2563EB' : '#9CA3AF',
      fillOpacity: isSelected ? 0.55 : 0.15,
    };
  };

  return (
    <div style={{ backgroundColor: '#F9FAFB', minHeight: '100vh', fontFamily: 'sans-serif', color: '#1F2937', padding: '24px' }}>
      <header style={{ maxWidth: '800px', margin: '0 auto 40px auto', textAlign: 'center' }}>
        <h1 style={{ fontSize: '32px', fontWeight: '800', color: '#111827', marginBottom: '8px' }}>How much does it cost to live in Manchester?</h1>
        <div style={{ fontSize: '15px', color: '#4B5563', lineHeight: '1.6', backgroundColor: '#FFFFFF', padding: '20px', borderRadius: '12px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)', border: '1px solid #E5E7EB' }}>
          Times are tough so I made this website to show young people a rough idea of what it costs to live independently in Manchester. There is obviously a lot of variables when moving out of your parents' house so dont take the numbers too literally!
        </div>
      </header>

      <main style={{ maxWidth: '1200px', margin: '0 auto', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '32px' }}>
        <section style={{ display: 'flex', flexDirection: 'column', gap: '32px' }}>
          
          <div style={{ backgroundColor: '#FFFFFF', padding: '24px', borderRadius: '12px', boxShadow: '0 1px 3px rgba(0,0,0,0.1)' }}>
            <h2 style={{ fontSize: '18px', fontWeight: '700', marginBottom: '16px' }}>Choose Your Area</h2>
            
            <div style={{ height: '380px', width: '100%', borderRadius: '8px', overflow: 'hidden', marginBottom: '16px', border: '1px solid #E5E7EB', position: 'relative', zIndex: 1 }}>
              {isMounted && geojsonData ? (
                <MapContainer center={[53.48, -2.24]} zoom={10} style={{ height: '100%', width: '100%' }} zoomControl={true}>
                  <TileLayer
                    url="https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png"
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
                  />
                  <GeoJSON
                    ref={geojsonLayerRef}
                    data={geojsonData}
                    style={geojsonStyle}
                    onEachFeature={onEachBorough}
                  />
                </MapContainer>
              ) : (
                <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#F3F4F6', color: '#6B7280' }}>
                  Loading local JSON dataset properties...
                </div>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', padding: '16px', backgroundColor: '#EFF6FF', borderRadius: '8px', border: '1px solid #BFDBFE', marginBottom: '20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '14px', fontWeight: '700', color: '#1E40AF' }}>Selected District:</span>
                <span style={{ fontSize: '15px', fontWeight: '600', color: '#1E3A8A' }}>{selectedRegion}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid #BFDBFE', paddingTop: '10px' }}>
                <span style={{ fontSize: '14px', fontWeight: '700', color: '#1E40AF' }}>Average Monthly Rent ({propertySize}):</span>
                <span style={{ fontSize: '18px', fontWeight: '800', color: '#2563EB' }}>£{Math.round(monthlyCosts.housing).toLocaleString()}</span>
              </div>
            </div>

            <div style={{ borderTop: '1px solid #E5E7EB', paddingTop: '20px' }}>
              <h3 style={{ fontSize: '15px', fontWeight: '600', marginBottom: '12px' }}>Flat Size</h3>
              <div style={{ display: 'flex', gap: '8px' }}>
                {['studio', '1bed', '2bed', '3bed'].map((size) => (
                  <button
                    key={size}
                    onClick={() => setPropertySize(size as keyof typeof MARKET_BASELINES.byBedroomsRent)}
                    style={{
                      flex: 1,
                      padding: '12px',
                      borderRadius: '6px',
                      border: propertySize === size ? '2px solid #3B82F6' : '1px solid #E5E7EB',
                      backgroundColor: propertySize === size ? '#3B82F6' : '#FFFFFF',
                      color: propertySize === size ? '#FFFFFF' : '#4B5563',
                      textTransform: 'uppercase',
                      fontWeight: '600',
                      fontSize: '13px',
                      cursor: 'pointer'
                    }}
                  >
                    {size}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div style={{ backgroundColor: '#FFFFFF', padding: '24px', borderRadius: '12px', boxShadow: '0 1px 3px rgba(0,0,0,0.1)' }}>
            <h2 style={{ fontSize: '18px', fontWeight: '700', marginBottom: '16px' }}>Your Expected Monthly Spending</h2>
            
            <div style={{ marginBottom: '18px' }}>
              <label style={{ display: 'block', fontSize: '14px', fontWeight: '600', marginBottom: '6px' }}>Monthly Groceries (£)</label>
              <input
                type="number"
                value={foodBudget}
                onChange={(e) => setFoodBudget(Number(e.target.value))}
                style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid #D1D5DB', fontSize: '15px' }}
              />
            </div>

            <div style={{ marginBottom: '20px' }}>
              <label style={{ display: 'block', fontSize: '14px', fontWeight: '600', marginBottom: '6px' }}>Monthly Fun & Leisure (£)</label>
              <input
                type="number"
                value={leisureBudget}
                onChange={(e) => setLeisureBudget(Number(e.target.value))}
                style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid #D1D5DB', fontSize: '15px' }}
              />
            </div>

            <div style={{ marginBottom: '20px' }}>
              <label style={{ display: 'block', fontSize: '14px', fontWeight: '600', marginBottom: '6px' }}>Student Loan Plan</label>
              <select
                value={studentLoanPlan}
                onChange={(e) => setStudentLoanPlan(e.target.value as any)}
                style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid #D1D5DB', fontSize: '15px', backgroundColor: '#FFFFFF' }}
              >
                {Object.entries(STUDENT_LOAN_PLANS).map(([key, config]) => (
                  <option key={key} value={key}>{config.name}</option>
                ))}
              </select>
            </div>

            <div style={{ padding: '16px', backgroundColor: '#F3F4F6', borderRadius: '8px', marginBottom: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: hasCar ? '16px' : '0' }}>
                <div>
                  <span style={{ display: 'block', fontWeight: '600', fontSize: '14px' }}>How will you get around?</span>
                  <span style={{ fontSize: '12px', color: '#6B7280' }}>Car costs add up quickly compared to buses or trams</span>
                </div>
                <div style={{ display: 'flex', gap: '4px' }}>
                  <button
                    type="button"
                    onClick={() => setHasCar(false)}
                    style={{
                      padding: '8px 16px',
                      borderRadius: '6px',
                      border: '1px solid #D1D5DB',
                      backgroundColor: !hasCar ? '#FFFFFF' : 'transparent',
                      fontWeight: '600',
                      fontSize: '13px',
                      cursor: 'pointer'
                    }}
                  >
                    Public Transport
                  </button>
                  <button
                    type="button"
                    onClick={() => setHasCar(true)}
                    style={{
                      padding: '8px 16px',
                      borderRadius: '6px',
                      border: '1px solid #D1D5DB',
                      backgroundColor: hasCar ? '#FFFFFF' : 'transparent',
                      fontWeight: '600',
                      fontSize: '13px',
                      cursor: 'pointer'
                    }}
                  >
                    Own a Car
                  </button>
                </div>
              </div>

              {hasCar && (
                <div style={{ borderTop: '1px solid #E5E7EB', paddingTop: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', marginBottom: '4px' }}>Monthly Insurance (£)</label>
                    <input
                      type="number"
                      value={carInsurance}
                      onChange={(e) => setCarInsurance(Number(e.target.value))}
                      style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #D1D5DB' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', marginBottom: '4px' }}>Monthly Fuel (£)</label>
                    <input
                      type="number"
                      value={carFuel}
                      onChange={(e) => setCarFuel(Number(e.target.value))}
                      style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #D1D5DB' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', marginBottom: '4px' }}>Monthly Tax & Maintenance (£)</label>
                    <input
                      type="number"
                      value={carTaxMaintenance}
                      onChange={(e) => setCarTaxMaintenance(Number(e.target.value))}
                      style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #D1D5DB' }}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        <section style={{ display: 'flex', flexDirection: 'column', gap: '32px' }}>
          
          <div style={{ backgroundColor: '#FFFFFF', padding: '24px', borderRadius: '12px', boxShadow: '0 1px 3px rgba(0,0,0,0.1)' }}>
            <h2 style={{ fontSize: '18px', fontWeight: '700', marginBottom: '16px' }}>Salary Needed to Make It Work</h2>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginBottom: '24px' }}>
              <div style={{ backgroundColor: '#FEF2F2', padding: '16px', borderRadius: '8px', border: '1px solid #FCA5A5' }}>
                <span style={{ fontSize: '11px', color: '#991B1B', fontWeight: '700', textTransform: 'uppercase' }}>Minimum Salary (With 10% Safety Net)</span>
                <span style={{ display: 'block', fontSize: '24px', fontWeight: '800', color: '#7F1D1D', marginTop: '2px' }}>
                  £{isMounted ? calculations.minimum.gross.toLocaleString() : calculations.minimum.gross} <span style={{ fontSize: '14px', fontWeight: '400' }}>/ year gross</span>
                </span>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', marginTop: '6px', borderTop: '1px dashed #FCA5A5', paddingTop: '6px', fontSize: '13px', color: '#7F1D1D' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Monthly Take-home Pay:</span>
                    <span style={{ fontWeight: '700' }}>£{isMounted ? calculations.minimum.netMonthly.toLocaleString() : calculations.minimum.netMonthly}</span>
                  </div>
                  {calculations.minimum.studentLoanMonthly > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#B91C1C' }}>
                      <span>Student Loan Deduction included:</span>
                      <span>-£{calculations.minimum.studentLoanMonthly}/mo</span>
                    </div>
                  )}
                </div>
              </div>

              <div style={{ backgroundColor: '#EFF6FF', padding: '16px', borderRadius: '8px', border: '1px solid #BFDBFE' }}>
                <span style={{ fontSize: '11px', color: '#1E40AF', fontWeight: '700', textTransform: 'uppercase' }}>Comfortable Salary Goal</span>
                <span style={{ display: 'block', fontSize: '24px', fontWeight: '800', color: '#1E3A8A', marginTop: '2px' }}>
                  £{isMounted ? calculations.comfortable.gross.toLocaleString() : calculations.comfortable.gross} <span style={{ fontSize: '14px', fontWeight: '400' }}>/ year gross</span>
                </span>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', marginTop: '6px', borderTop: '1px dashed #BFDBFE', paddingTop: '6px', fontSize: '13px', color: '#1E3A8A' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Monthly Take-home Pay:</span>
                    <span style={{ fontWeight: '700' }}>£{isMounted ? calculations.comfortable.netMonthly.toLocaleString() : calculations.comfortable.netMonthly}</span>
                  </div>
                  {calculations.comfortable.studentLoanMonthly > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#2563EB' }}>
                      <span>Student Loan Deduction included:</span>
                      <span>-£{calculations.comfortable.studentLoanMonthly}/mo</span>
                    </div>
                  )}
                </div>
              </div>

              <div style={{ backgroundColor: '#F0FDF4', padding: '16px', borderRadius: '8px', border: '1px solid #BBF7D0' }}>
                <span style={{ fontSize: '11px', color: '#166534', fontWeight: '700', textTransform: 'uppercase' }}>Ideal Savings Salary</span>
                <span style={{ display: 'block', fontSize: '24px', fontWeight: '800', color: '#14532D', marginTop: '2px' }}>
                  £{isMounted ? calculations.high.gross.toLocaleString() : calculations.high.gross} <span style={{ fontSize: '14px', fontWeight: '400' }}>/ year gross</span>
                </span>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', marginTop: '6px', borderTop: '1px dashed #BBF7D0', paddingTop: '6px', fontSize: '13px', color: '#14532D' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Monthly Take-home Pay:</span>
                    <span style={{ fontWeight: '700' }}>£{isMounted ? calculations.high.netMonthly.toLocaleString() : calculations.high.netMonthly}</span>
                  </div>
                  {calculations.high.studentLoanMonthly > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#166534' }}>
                      <span>Student Loan Deduction included:</span>
                      <span>-£{calculations.high.studentLoanMonthly}/mo</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <h3 style={{ fontSize: '15px', fontWeight: '600', marginBottom: '12px' }}>Monthly Cost Split</h3>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '20px', backgroundColor: '#FAFAFA', padding: '16px', borderRadius: '8px' }}>
              <canvas ref={canvasRef} width="410" height="200" style={{ maxWidth: '100%' }} />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', paddingBottom: '8px', borderBottom: '1px solid #F3F4F6' }}>
                <span style={{ color: '#4B5563' }}>Rent</span>
                <span style={{ fontWeight: '600' }}>£{Math.round(monthlyCosts.housing)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', paddingBottom: '8px', borderBottom: '1px solid #F3F4F6' }}>
                <span style={{ color: '#4B5563' }}>Council Tax</span>
                <span style={{ fontWeight: '600' }}>£{Math.round(monthlyCosts.councilTax)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', paddingBottom: '8px', borderBottom: '1px solid #F3F4F6' }}>
                <span style={{ color: '#4B5563' }}>Bills & Utilities</span>
                <span style={{ fontWeight: '600' }}>£{Math.round(monthlyCosts.utilities)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', paddingBottom: '8px', borderBottom: '1px solid #F3F4F6' }}>
                <span style={{ color: '#4B5563' }}>Groceries</span>
                <span style={{ fontWeight: '600' }}>£{monthlyCosts.food}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', paddingBottom: '8px', borderBottom: '1px solid #F3F4F6' }}>
                <span style={{ color: '#4B5563' }}>Travel & Transport</span>
                <span style={{ fontWeight: '600' }}>£{monthlyCosts.transport}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', paddingBottom: '8px', borderBottom: '1px solid #F3F4F6' }}>
                <span style={{ color: '#4B5563' }}>Fun & Leisure</span>
                <span style={{ fontWeight: '600' }}>£{monthlyCosts.leisure}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', paddingTop: '4px' }}>
                <span style={{ fontWeight: '700' }}>Total Monthly Bills</span>
                <span style={{ fontWeight: '700', color: '#3B82F6' }}>£{Math.round(monthlyCosts.total)}</span>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}