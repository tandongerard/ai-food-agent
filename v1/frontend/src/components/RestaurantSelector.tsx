import React, { useState } from 'react';
import { Store, Loader2, Star, Clock } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

interface Restaurant {
  id: string;
  name: string;
  rating?: number;
  deliveryTime?: number;
  cuisines?: string[];
  cloudinaryImageId?: string;
}

interface RestaurantSelectorProps {
  isOpen: boolean;
  restaurants: Restaurant[];
  onSelect: (restaurant: Restaurant) => void;
  isApplying?: boolean;
}

const RestaurantSelector: React.FC<RestaurantSelectorProps> = ({
  isOpen,
  restaurants,
  onSelect,
  isApplying = false,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  if (!isOpen || restaurants.length === 0) return null;

  return (
    <AnimatePresence>
      <motion.div
        className="modal-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
      >
        <motion.div
          className="modal-card"
          initial={{ opacity: 0, y: 24, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 24, scale: 0.96 }}
          transition={{ type: 'spring', damping: 25, stiffness: 300 }}
          style={{ maxWidth: 480, width: '100%' }}
        >
          {/* Header */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
            <div style={{
              width: 48, height: 48, borderRadius: 12,
              background: 'linear-gradient(135deg, #ec4899, #be185d)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <Store style={{ width: 24, height: 24, color: 'white' }} />
            </div>
            <div>
              <h2 style={{ fontSize: 18, fontWeight: 700, color: '#f1f5f9', margin: 0 }}>Multiple Matches Found</h2>
              <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)', margin: 0, fontFamily: 'JetBrains Mono, monospace' }}>
                Which one did you mean?
              </p>
            </div>
          </div>

          {/* Restaurant list */}
          <div style={{ maxHeight: 380, overflowY: 'auto', marginBottom: 16 }}>
            {restaurants.map((restaurant, i) => {
              const isSelected = selectedId === restaurant.id;

              return (
                <motion.div
                  key={restaurant.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.05 }}
                  onClick={() => {
                    if (!isApplying) {
                      setSelectedId(restaurant.id);
                      onSelect(restaurant);
                    }
                  }}
                  style={{
                    background: 'rgba(255,255,255,0.02)',
                    border: `1px solid ${isSelected ? 'rgba(236,72,153,0.3)' : 'rgba(255,255,255,0.04)'}`,
                    borderRadius: 12,
                    padding: 14,
                    marginBottom: 8,
                    cursor: isApplying ? 'not-allowed' : 'pointer',
                    opacity: isApplying && !isSelected ? 0.5 : 1,
                    position: 'relative',
                    transition: 'border 0.2s, background 0.2s'
                  }}
                  whileHover={!isApplying ? { background: 'rgba(255,255,255,0.04)' } : {}}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                    <div style={{ flex: 1 }}>
                      {/* Title */}
                      <p style={{ fontSize: 14, fontWeight: 600, color: '#f1f5f9', margin: '0 0 4px' }}>
                        {restaurant.name}
                      </p>

                      <div style={{ display: 'flex', gap: 12, fontSize: 12, color: 'rgba(255,255,255,0.4)' }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 4, color: '#f59e0b', fontWeight: 600 }}>
                          <Star style={{ width: 12, height: 12, fill: 'currentColor' }} /> {restaurant.rating || '--'}
                        </span>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <Clock style={{ width: 12, height: 12 }} /> {restaurant.deliveryTime ? `${restaurant.deliveryTime} mins` : '--'}
                        </span>
                      </div>
                      
                      {restaurant.cuisines && restaurant.cuisines.length > 0 && (
                        <p style={{ fontSize: 11, color: 'rgba(255,255,255,0.3)', margin: '6px 0 0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {restaurant.cuisines.join(', ')}
                        </p>
                      )}
                    </div>

                    {isApplying && isSelected && (
                      <Loader2 style={{ width: 18, height: 18, color: '#ec4899', animation: 'spin 1s linear infinite' }} />
                    )}
                  </div>
                </motion.div>
              );
            })}
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};

export default RestaurantSelector;
