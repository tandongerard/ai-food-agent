import React from 'react';
import { Star, Clock, Leaf, CheckCircle2 } from 'lucide-react';

interface RestaurantCardProps {
  name: string;
  rating: number;
  deliveryTime: number;
  cuisines?: string[];
  isSelected?: boolean;
  isVeg?: boolean;
  menuItems?: { name: string; price: number; isVeg?: boolean }[];
}

const RestaurantCard: React.FC<RestaurantCardProps> = ({
  name,
  rating,
  deliveryTime,
  cuisines = [],
  isSelected = false,
  menuItems = [],
}) => {
  return (
    <div className={`restaurant-card ${isSelected ? 'selected' : ''}`}>
      {/* Selected badge */}
      {isSelected && (
        <div className="flex items-center gap-1.5 mb-3">
          <CheckCircle2 className="w-3.5 h-3.5 text-swiggy" />
          <span className="text-[10px] font-mono font-bold text-swiggy tracking-wider uppercase">
            Selected
          </span>
        </div>
      )}

      {/* Restaurant name */}
      <h3 className="text-lg font-bold text-ink-primary mb-1">{name}</h3>

      {/* Cuisines */}
      {cuisines.length > 0 && (
        <p className="text-xs text-ink-tertiary mb-3">{cuisines.join(' • ')}</p>
      )}

      {/* Stats row */}
      <div className="flex items-center gap-4 mb-4">
        <div className="flex items-center gap-1.5">
          <div className="flex items-center gap-0.5 bg-emerald/10 px-2 py-0.5 rounded-md">
            <Star className="w-3 h-3 text-emerald fill-emerald" />
            <span className="text-xs font-bold text-emerald">{rating.toFixed(1)}</span>
          </div>
        </div>
        <div className="flex items-center gap-1 text-ink-secondary">
          <Clock className="w-3 h-3" />
          <span className="text-xs font-medium">{deliveryTime} min</span>
        </div>
      </div>

      {/* Menu items */}
      {menuItems.length > 0 && (
        <div className="border-t border-white/[0.06] pt-3 space-y-2">
          <span className="text-[10px] font-mono text-ink-tertiary tracking-wider uppercase">
            Menu Items
          </span>
          {menuItems.map((item, i) => (
            <div key={i} className="flex items-center justify-between py-1.5">
              <div className="flex items-center gap-2">
                <div className={`w-3.5 h-3.5 rounded-sm border flex items-center justify-center ${item.isVeg ? 'border-emerald' : 'border-red-500'}`}>
                  <div className={`w-1.5 h-1.5 rounded-full ${item.isVeg ? 'bg-emerald' : 'bg-red-500'}`} />
                </div>
                <span className="text-sm text-ink-primary">{item.name}</span>
              </div>
              <span className="text-sm font-medium text-ink-secondary">₹{item.price}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default RestaurantCard;
