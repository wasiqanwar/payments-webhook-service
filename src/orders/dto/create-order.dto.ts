import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsString } from 'class-validator';
import { PRODUCT_SKUS } from '../catalog';

export class CreateOrderDto {
  @ApiProperty({
    example: 'blue-notebook',
    enum: PRODUCT_SKUS,
    description: 'Sku from the built-in demo catalog. Price and currency come from the catalog.',
  })
  @IsString()
  @IsIn(PRODUCT_SKUS)
  sku!: string;
}
