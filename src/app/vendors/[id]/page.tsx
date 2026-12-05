import Link from 'next/link';
import { notFound } from 'next/navigation';
import Navbar from '@/components/Navbar';
import { VendorModel } from '@/lib/models/vendor.model';
import { ArrowLeft, Building2, MapPin, Phone, Globe } from 'lucide-react';

export default async function VendorDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const vendor = await VendorModel.getById(id);

  if (!vendor || !vendor.isApproved) notFound();

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#FAF8F4', color: '#211D17' }}>
      <Navbar />
      <main style={{ maxWidth: '48rem', margin: '0 auto', padding: '2rem 1rem' }}>
        <Link href="/" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: '#0F6E64', fontWeight: 600, marginBottom: '1.5rem' }}>
          <ArrowLeft size={16} /> Back to community feed
        </Link>

        <section style={{ backgroundColor: '#FFFFFF', border: '1px solid #D6CFC0', borderRadius: '12px', padding: '2rem', boxShadow: '0 4px 16px rgba(33,29,23,0.06)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '1rem' }}>
            <Building2 size={28} color="#0F6E64" />
            <span style={{ padding: '4px 10px', borderRadius: '9999px', backgroundColor: '#E1F0EA', color: '#0B5850', fontSize: '12px', fontWeight: 700 }}>
              APPROVED PROVIDER
            </span>
          </div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 700, fontFamily: 'var(--font-display)' }}>{vendor.companyName}</h1>
          <p style={{ marginTop: '6px', color: '#0F6E64', fontSize: '13px', fontWeight: 700, textTransform: 'uppercase' }}>
            {vendor.businessType.replace(/_/g, ' ')}
          </p>
          <p style={{ marginTop: '1.25rem', color: '#59524A', lineHeight: 1.7 }}>{vendor.description}</p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '1.5rem', paddingTop: '1.5rem', borderTop: '1px solid #D6CFC0', color: '#59524A' }}>
            <p style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <MapPin size={16} color="#0F6E64" /> {vendor.address}
            </p>
            {vendor.contactPhone && (
              <a href={`tel:${vendor.contactPhone}`} style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#0F6E64' }}>
                <Phone size={16} /> {vendor.contactPhone}
              </a>
            )}
            {vendor.website && (
              <a href={vendor.website} target="_blank" rel="noreferrer" style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#0F6E64' }}>
                <Globe size={16} /> Visit website
              </a>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
