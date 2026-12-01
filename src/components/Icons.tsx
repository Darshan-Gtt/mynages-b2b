import {
  BedDouble, Book, Building2, Car, Factory, Fan, FlaskConical, Gauge, HardDrive, Laptop, Monitor, Package, Printer, Server, Sofa, Stethoscope, Truck, Wrench, Zap, type LucideProps,
} from 'lucide-react';

const MAP: Record<string, React.ComponentType<LucideProps>> = {
  laptop: Laptop, factory: Factory, gauge: Gauge, car: Car, sofa: Sofa, printer: Printer, zap: Zap, server: Server, truck: Truck,
  wrench: Wrench, building: Building2, package: Package, monitor: Monitor, 'hard-drive': HardDrive, fan: Fan, flask: FlaskConical, stethoscope: Stethoscope, book: Book, bed: BedDouble,
};

export function CatIcon({ name, size = 18 }: { name?: string; size?: number }) {
  const C = (name && MAP[name]) || Package;
  return <C size={size} />;
}
