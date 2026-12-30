export type FoodConfidence = 'tinggi' | 'sedang' | 'perkiraan';

export interface EstimatedFoodItem {
  id: string;
  name: string;
  portion: string;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  confidence: FoodConfidence;
  sourceNote: string;
}

export interface FoodSourceCitation {
  url: string;
  title: string;
}

export interface FoodEstimateResponse {
  query: string;
  items: EstimatedFoodItem[];
  total: {
    calories: number;
    protein: number;
    carbs: number;
    fats: number;
  };
  waterLitersSuggestion: number;
  summary: string;
  sources: FoodSourceCitation[];
  usedWebSearch?: boolean;
  cached?: boolean;
  notice?: string;
}
