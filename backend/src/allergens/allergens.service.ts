import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CheckOrderAllergiesDto, ConfirmAllergyWarningDto, CreateIngredientDto, SetUserAllergiesDto } from './dto/allergens.dto';

export const STANDARD_ALLERGENS = [
  { code: 'PEANUTS', name: 'Peanuts', description: 'Peanuts and peanut derivatives' },
  { code: 'MILK', name: 'Milk / Dairy', description: 'Lactose, butter, cheese, cream, milk' },
  { code: 'EGG', name: 'Egg', description: 'Egg whites, egg yolks, mayonnaise' },
  { code: 'FISH', name: 'Fish', description: 'Fresh, saltwater fish, fish sauces' },
  { code: 'SHELLFISH', name: 'Shellfish / Crustaceans', description: 'Shrimp, crab, lobster, prawns' },
  { code: 'SOY', name: 'Soy / Soybeans', description: 'Soy sauce, tofu, edamame, lecithin' },
  { code: 'GLUTEN', name: 'Gluten / Wheat', description: 'Wheat flour, barley, rye, bread, pasta' },
  { code: 'SESAME', name: 'Sesame', description: 'Sesame seeds, tahini, sesame oil' },
  { code: 'TREE_NUTS', name: 'Tree Nuts', description: 'Almonds, walnuts, cashews, pistachios, hazelnuts' },
  { code: 'MUSTARD', name: 'Mustard', description: 'Mustard seeds, mustard powder, sauces' },
  { code: 'CELERY', name: 'Celery', description: 'Celery stalks, seeds, celery salt' },
  { code: 'SULPHITES', name: 'Sulphites', description: 'Preservatives found in wine, dried fruit' },
  { code: 'LUPIN', name: 'Lupin', description: 'Lupin flour, seeds' },
  { code: 'MOLLUSCS', name: 'Molluscs', description: 'Clams, mussels, oysters, squid, octopus' },
];

const ALLERGEN_SYNONYMS: Record<string, string> = {
  DAIRY: 'MILK',
  MILK: 'MILK',
  LACTOSE: 'MILK',
  PEANUT: 'PEANUTS',
  PEANUTS: 'PEANUTS',
  NUTS: 'TREE_NUTS',
  'TREE NUTS': 'TREE_NUTS',
  TREE_NUTS: 'TREE_NUTS',
  WHEAT: 'GLUTEN',
  GLUTEN: 'GLUTEN',
  EGGS: 'EGG',
  EGG: 'EGG',
  SOYBEANS: 'SOY',
  SOY: 'SOY',
  CRUSTACEANS: 'SHELLFISH',
  SHELLFISH: 'SHELLFISH',
  FISH: 'FISH',
};

@Injectable()
export class AllergensService {
  constructor(private prisma: PrismaService) {}

  private normalizeToken(raw: string): string {
    const cleaned = raw.trim().toUpperCase();
    return ALLERGEN_SYNONYMS[cleaned] || cleaned;
  }

  private tokenizeAllergens(csv: string): Set<string> {
    const tokens = new Set<string>();
    for (const part of csv.split(/[,;|/]+/)) {
      const trimmed = part.trim();
      if (!trimmed || trimmed.toUpperCase() === 'NONE') continue;
      tokens.add(this.normalizeToken(trimmed));
    }
    return tokens;
  }

  async getAllergenTaxonomy() {
    return STANDARD_ALLERGENS;
  }

  async getUserAllergies(userId: string) {
    return this.prisma.userAllergy.findMany({
      where: { userId },
    });
  }

  async setUserAllergies(userId: string, dto: SetUserAllergiesDto) {
    const uniqueAllergens = Array.from(
      new Set(dto.allergens.map((a) => a.trim()).filter(Boolean)),
    );

    await this.prisma.$transaction(async (tx) => {
      await tx.userAllergy.deleteMany({
        where: { userId },
      });

      if (uniqueAllergens.length > 0) {
        await tx.userAllergy.createMany({
          data: uniqueAllergens.map((alg) => ({
            userId,
            allergenName: alg,
            severity: 'HIGH',
          })),
        });
      }
    });

    return this.getUserAllergies(userId);
  }

  async createIngredient(dto: CreateIngredientDto) {
    return this.prisma.ingredient.upsert({
      where: { name: dto.name },
      create: {
        name: dto.name,
        allergensCsv: dto.allergensCsv || '',
      },
      update: {
        allergensCsv: dto.allergensCsv || '',
      },
    });
  }

  async validateOrderAllergies(userId: string, dto: CheckOrderAllergiesDto) {
    const userAllergies = await this.prisma.userAllergy.findMany({
      where: { userId },
    });

    if (userAllergies.length === 0) {
      return {
        safe: true,
        hasConflict: false,
        warnings: [],
        conflictingItems: [],
      };
    }

    const userAllergenPairs = userAllergies.map((a) => ({
      raw: a.allergenName.trim().toUpperCase(),
      normalized: this.normalizeToken(a.allergenName),
    }));

    const menuItems = await this.prisma.menuItem.findMany({
      where: { id: { in: dto.menuItemIds } },
      include: {
        ingredients: {
          include: { ingredient: true },
        },
      },
    });

    const warnings: { menuItemId: string; itemName: string; matchedAllergens: string[] }[] = [];

    for (const item of menuItems) {
      const itemTokens = this.tokenizeAllergens(item.allergensCsv || '');
      for (const ing of item.ingredients) {
        for (const tok of this.tokenizeAllergens(ing.ingredient.allergensCsv || '')) {
          itemTokens.add(tok);
        }
      }

      const matched: string[] = [];
      for (const userAlg of userAllergenPairs) {
        if (itemTokens.has(userAlg.normalized) || itemTokens.has(userAlg.raw)) {
          matched.push(userAlg.raw);
        }
      }

      if (matched.length > 0) {
        warnings.push({
          menuItemId: item.id,
          itemName: item.name,
          matchedAllergens: Array.from(new Set(matched)),
        });
      }
    }

    const hasConflict = warnings.length > 0;

    return {
      safe: !hasConflict,
      hasConflict,
      userAllergies: userAllergenPairs.map((u) => u.raw),
      warnings,
      conflictingItemsCount: warnings.length,
      warningMessage: hasConflict
        ? `ALLERGY WARNING: ${warnings.length} item(s) in your order match your registered health allergy profiles!`
        : 'All items are safe based on your registered allergy profile.',
    };
  }

  async confirmAllergyWarning(userId: string, dto: ConfirmAllergyWarningDto) {
    const logEntries = dto.menuItemIds.map((itemId) => ({
      userId,
      menuItemId: itemId,
      allergensDetected: 'USER_ACKNOWLEDGED_ALLERGY_MATCH',
      confirmedByUser: dto.confirmedByUser,
    }));

    await this.prisma.allergyWarningLog.createMany({
      data: logEntries,
    });

    return {
      success: true,
      loggedCount: logEntries.length,
      timestamp: new Date(),
    };
  }
}
